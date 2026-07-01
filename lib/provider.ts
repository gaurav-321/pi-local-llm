/**
 * Pi provider registration and model list refresh for llama-swap.
 */

import type { ExtensionAPI, ProviderModelConfig } from "@earendil-works/pi-coding-agent";

import { buildModelLimits, resolveContextWindow, resolveMaxTokens } from "./context.js";
import { fetchModels, LlamaSwapClientError } from "./client.js";
import { buildBaseUrl } from "./url.js";
import type { LlamaSwapConfig, LlamaSwapServerConfig, OpenAIModelEntry, RefreshResult } from "./types.js";

export const PROVIDER_ID = "llama-swap";

/**
 * Detected server types.
 */
export type ServerType = "llama-cpp" | "llama-swap" | "lmstudio" | "unknown";

/**
 * Detects the type of llama-swap server based on /v1/models response.
 * @param baseUrl - Base URL of the server.
 * @param apiKey - Optional API key.
 * @returns Detected server type.
 */
async function detectServerTypeFromV1Models(baseUrl: string, apiKey?: string): Promise<ServerType> {
	try {
		const response = await fetch(baseUrl + "/models", {
			headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
		});
		if (!response.ok) {
			return "llama-cpp";
		}

		const data = await response.json();

		// LM Studio: /v1/models returns {"data": [...]} with minimal fields (id, object, owned_by)
		// Then /api/v1/models returns {"models": [...]} with rich metadata (type, publisher, key, capabilities)
		if (data.data && Array.isArray(data.data) && data.data.length > 0) {
			const firstModel = data.data[0];
			// LM Studio models have minimal fields
			if ("type" in firstModel && firstModel.type === "llm") {
				return "lmstudio";
			}
			// Check if it has LM Studio rich metadata pattern
			if ("capabilities" in firstModel && firstModel.capabilities && typeof firstModel.capabilities === "object") {
				// Could be LM Studio or llama-cpp with capabilities
				// Try /api/v1/models to confirm
				const lmStudioUrl = baseUrl.replace("/v1", "/api/v1");
				try {
					const lmResponse = await fetch(lmStudioUrl + "/models", {
						headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
					});
					if (lmResponse.ok) {
						const lmData = await lmResponse.json();
						if (lmData.models && Array.isArray(lmData.models)) {
							return "lmstudio";
						}
					}
				} catch {
					// Not LM Studio
				}
			}
		}

		// llama-swap: /v1/models returns {"data": [...]} with architecture, capabilities, context_length
		if (data.data && Array.isArray(data.data) && data.data.length > 0) {
			const firstModel = data.data[0];
			if ("architecture" in firstModel && firstModel.architecture && typeof firstModel.architecture === "object") {
				return "llama-swap";
			}
		}

		// Default to llama-cpp
		return "llama-cpp";
	} catch {
		return "llama-cpp";
	}
}

/**
 * Generates a unique provider ID for a server based on its name or URL.
 * @param serverConfig - Server configuration.
 * @returns Unique provider ID suffix.
 */
function getServerProviderId(serverConfig: LlamaSwapServerConfig): string {
	if (serverConfig.name) {
		return `llama-swap/${serverConfig.name}`;
	}
	// Generate ID from origin+port
	const origin = serverConfig.origin.replace(/^https?:\/\//, "").replace(/:\d+$/, "");
	return `llama-swap/${origin}-${serverConfig.port}`;
}

/**
 * Placeholder apiKey so pi lists models when llama-swap has no apiKeys.
 * OpenAI client may send `Authorization: Bearer <this>`; most open local proxies ignore it.
 */
export const NO_AUTH_API_KEY_PLACEHOLDER = "local-no-auth";

/** Whether a successful provider registration has occurred this session. */
let hasRegisteredProvider = false;

/**
 * Checks if a model supports text input.
 * @param model - OpenAI model entry from /v1/models.
 * @returns true if model supports text input.
 */
function hasTextInputCapability(model: OpenAIModelEntry): boolean {
	// Check architecture.input_modalities for "text"
	if (model.architecture?.input_modalities) {
		if (model.architecture.input_modalities.includes("text")) {
			return true;
		}
		// If modalities are specified but "text" is not included, exclude the model
		return false;
	}

	// If architecture.input_modalities is not present (e.g., LM Studio), filter by name
	const id = model.id.toLowerCase();
	// Skip embedding models, audio models, and other non-chat models
	if (id.includes("embedding") || id.includes("embed") || id.includes("audio") || id.includes("asr")) {
		return false;
	}
	return true;
}

/**
 * Detects if a model supports image input based on llama-swap API response.
 * @param model - OpenAI model entry from /v1/models.
 * @returns true if model supports image input.
 */
function hasImageCapability(model: OpenAIModelEntry): boolean {
	// Check architecture.input_modalities for "image"
	if (model.architecture?.input_modalities?.includes("image")) {
		return true;
	}

	// Check capabilities.vision flag
	if (model.capabilities?.vision === true) {
		return true;
	}

	// For LM Studio models (no metadata), check name for vision indicators
	if (!model.architecture?.input_modalities && !model.capabilities?.vision) {
		const id = model.id.toLowerCase();
		if (id.includes("vision") || id.includes("multimodal") || id.includes("vl") || id.includes("clip")) {
			return true;
		}
	}

	return false;
}

/**
 * Detects if a model supports reasoning/thinking based on API response.
 * @param model - OpenAI model entry from /v1/models.
 * @param serverType - Detected server type.
 * @returns true if model supports reasoning.
 */
function hasReasoningCapability(model: OpenAIModelEntry, serverType: ServerType): boolean {
	// For llama-cpp/llama-swap, assume all models support reasoning
	if (serverType === "llama-cpp" || serverType === "llama-swap") {
		return true;
	}

	// For LM Studio, check capabilities.reasoning
	if (serverType === "lmstudio" && model.capabilities?.reasoning) {
		const reasoning = model.capabilities.reasoning;
		if (reasoning.allowed_options && Array.isArray(reasoning.allowed_options)) {
			return reasoning.allowed_options.includes("on") || reasoning.allowed_options.includes("reasoning");
		}
	}

	return false;
}

/**
 * Prefixes model IDs with server name for display purposes.
 * The original ID is used for LLM API calls.
 * @param model - Model entry.
 * @param serverName - Server name or ID.
 * @returns New model entry with prefixed name.
 */
function prefixModelId(model: OpenAIModelEntry, serverName: string): OpenAIModelEntry {
	return {
		...model,
		// Keep original ID for LLM API calls (no prefix)
		// name is prefixed for display
		name: model.name ? `${serverName}/${model.name}` : model.name,
	};
}

/**
 * Maps OpenAI model entries to pi provider model definitions.
 * @param entries - Models from GET /v1/models.
 * @param contextByModel - Resolved context window per model id.
 * @param maxTokensByModel - Resolved max output tokens per model id.
 * @param serverType - Detected server type.
 * @returns Pi-compatible model configs.
 */
export function mapOpenAIModelsToPi(
	entries: OpenAIModelEntry[],
	contextByModel: Map<string, number>,
	maxTokensByModel: Map<string, number>,
	serverType: ServerType,
): ProviderModelConfig[] {
	return entries
		.filter((model) => hasTextInputCapability(model))
		.map((model) => {
			const contextWindow = resolveContextWindow(model.id, contextByModel);
			const maxTokens = resolveMaxTokens(model.id, maxTokensByModel, contextWindow);
			const name = typeof model.name === "string" && model.name.length > 0 ? model.name : model.id;
			const supportsImage = hasImageCapability(model);
			const supportsReasoning = hasReasoningCapability(model, serverType);

			return {
				id: model.id,
				name,
				reasoning: supportsReasoning,
				input: supportsImage ? (["text", "image"] as ("text" | "image")[]) : (["text"] as ("text" | "image")[]),
				cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
				contextWindow,
				maxTokens,
			};
		});
}

/**
 * Fetches models from LM Studio /api/v1/models endpoint.
 * @param baseUrl - Base URL of the server.
 * @param apiKey - Optional API key.
 * @returns Array of LM Studio model entries.
 */
async function fetchLMStudioModels(baseUrl: string, apiKey?: string): Promise<OpenAIModelEntry[]> {
	try {
		const lmStudioUrl = baseUrl.replace("/v1", "/api/v1");
		const response = await fetch(lmStudioUrl + "/models", {
			headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
		});
		if (response.ok) {
			const data = await response.json();
			if (data.models && Array.isArray(data.models)) {
				return data.models.map((model: any) => ({
					id: model.key || model.display_name || "unknown",
					name: model.display_name,
					type: model.type,
					architecture: {
						input_modalities: model.type === "llm" ? ["text"] : [],
					},
					capabilities: model.capabilities || {},
					max_context_length: model.max_context_length,
				}));
			}
		}
	} catch {
		// Fall through to /v1/models
	}
	return [];
}

/**
 * Fetches models from a single llama-swap server with type detection.
 * @param serverConfig - Server configuration.
 * @returns Array of model entries or empty array on error.
 */
async function fetchModelsFromServer(serverConfig: LlamaSwapServerConfig): Promise<OpenAIModelEntry[]> {
	const baseUrl = buildBaseUrl(serverConfig);
	try {
		// Detect server type from /v1/models
		const serverType = await detectServerTypeFromV1Models(baseUrl, serverConfig.apiKey);

		let entries: OpenAIModelEntry[];

		// For LM Studio, use /api/v1/models endpoint (rich metadata)
		if (serverType === "lmstudio") {
			entries = await fetchLMStudioModels(baseUrl, serverConfig.apiKey);
		} else {
			// For llama-cpp and llama-swap, use /v1/models endpoint
			entries = await fetchModels(baseUrl, serverConfig.apiKey);
		}

		const serverName = serverConfig.name || `${serverConfig.origin.replace(/^https?:\/\//, "").replace(/:\d+$/, "")}-${serverConfig.port}`;
		return entries.map((model) => prefixModelId(model, serverName));
	} catch {
		return [];
	}
}

/**
 * Registers the llama-swap provider with the given models.
 * @param pi - Pi extension API.
 * @param config - Connection settings.
 * @param models - Model list (may be empty).
 */
export function registerLlamaSwapProvider(
	pi: ExtensionAPI,
	config: LlamaSwapConfig,
	models: ProviderModelConfig[],
): void {
	const baseUrl = buildBaseUrl(config);
	const hasKey = Boolean(config.apiKey?.trim());

	const providerConfig = {
		name: "Llama Swap",
		baseUrl,
		api: "openai-completions" as const,
		models,
		...(hasKey
			? { apiKey: config.apiKey, authHeader: true }
			: models.length > 0
				? { apiKey: NO_AUTH_API_KEY_PLACEHOLDER }
				: {}),
	};

	pi.registerProvider(PROVIDER_ID, providerConfig);
	hasRegisteredProvider = true;
}

/**
 * Fetches models from all configured servers and registers a unified provider.
 * On failure after a prior success, leaves the previous registration untouched.
 * @param pi - Pi extension API.
 * @param config - Effective connection settings with servers array.
 * @param options - `isInitial`: first load; may register empty provider on failure.
 * @returns Refresh outcome with model count.
 */
export async function refreshProvider(
	 pi: ExtensionAPI,
	config: LlamaSwapConfig,
	options?: { isInitial?: boolean },
): Promise<RefreshResult> {
	// Fetch models from all servers in parallel
	const serverResults = await Promise.all(
		config.servers.map(async (serverConfig) => {
			const baseUrl = buildBaseUrl(serverConfig);
			const serverType = await detectServerTypeFromV1Models(baseUrl, serverConfig.apiKey);
			const entries = await fetchModelsFromServer(serverConfig);
			const { contextByModel, maxTokensByModel } = await buildModelLimits(entries, serverConfig, serverConfig.contextOverrides);
			return { serverConfig, serverType, entries, contextByModel, maxTokensByModel };
		}),
	);

	// Merge results from all servers
	const allEntries: OpenAIModelEntry[] = [];
	const allContextByModel = new Map<string, number>();
	const allMaxTokensByModel = new Map<string, number>();
	const serverTypes = new Map<string, ServerType>();

	for (const result of serverResults) {
		const serverName = result.serverConfig.name || `${result.serverConfig.origin.replace(/^https?:\/\//, "").replace(/:\d+$/, "")}-${result.serverConfig.port}`;
		serverTypes.set(serverName, result.serverType);
		allEntries.push(...result.entries);

		for (const [id, ctx] of result.contextByModel) {
			allContextByModel.set(id, ctx);
		}
		for (const [id, tokens] of result.maxTokensByModel) {
			allMaxTokensByModel.set(id, tokens);
		}
	}

	// Use the most common server type for reasoning detection
	const typeCounts = new Map<ServerType, number>();
	for (const type of serverTypes.values()) {
		typeCounts.set(type, (typeCounts.get(type) || 0) + 1);
	}
	const defaultServerType = typeCounts.size > 0 ? (typeCounts.entries().reduce((a, b) => a[1] >= b[1] ? a : b)[0] as ServerType) : "llama-cpp";
	const models = mapOpenAIModelsToPi(allEntries, allContextByModel, allMaxTokensByModel, defaultServerType);

	if (hasRegisteredProvider) {
		pi.unregisterProvider(PROVIDER_ID);
	}

	// Register unified provider with all models
	const firstServer = config.servers[0];
	const baseUrl = buildBaseUrl(firstServer);
	registerLlamaSwapProvider(pi, firstServer, models);

	return { baseUrl, modelCount: models.length };
}
