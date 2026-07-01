/**
 * Pi provider registration and model list refresh for llama-swap.
 */

import type { ExtensionAPI, ProviderModelConfig } from "@earendil-works/pi-coding-agent";

import { buildModelLimits, resolveContextWindow, resolveMaxTokens } from "./context.js";
import { fetchModels } from "./client.js";
import { buildBaseUrl } from "./url.js";
import type { LlamaSwapConfig, LlamaSwapServerConfig, OpenAIModelEntry, RefreshResult } from "./types.js";

export const PROVIDER_ID = "llama-swap";

/** Detected server types. */
export type ServerType = "llama-cpp" | "llama-swap" | "lmstudio" | "unknown";

async function fetchJsonWithTimeout(url: string, apiKey?: string, timeoutMs = 3000): Promise<unknown> {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const response = await fetch(url, {
			headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
			signal: controller.signal,
		});
		if (!response.ok) return undefined;
		return await response.json();
	} finally {
		clearTimeout(timeout);
	}
}

function hasModelsArray(payload: unknown): payload is { models: unknown[] } {
	return Boolean(payload && typeof payload === "object" && Array.isArray((payload as { models?: unknown }).models));
}

function hasDataArray(payload: unknown): payload is { data: OpenAIModelEntry[] } {
	return Boolean(payload && typeof payload === "object" && Array.isArray((payload as { data?: unknown }).data));
}

/**
 * Detects server flavor from model endpoints.
 */
async function detectServerTypeFromV1Models(baseUrl: string, apiKey?: string): Promise<ServerType> {
	try {
		const data = await fetchJsonWithTimeout(`${baseUrl.replace(/\/$/, "")}/models`, apiKey);

		if (hasDataArray(data) && data.data.length > 0) {
			const firstModel = data.data[0];
			if (firstModel.architecture && typeof firstModel.architecture === "object") {
				return "llama-swap";
			}
		}

		// LM Studio's /v1/models is often minimal; /api/v1/models exposes rich metadata.
		const lmStudioUrl = baseUrl.replace(/\/v1\/?$/, "/api/v1");
		const lmData = await fetchJsonWithTimeout(`${lmStudioUrl}/models`, apiKey);
		if (hasModelsArray(lmData)) {
			return "lmstudio";
		}

		return "llama-cpp";
	} catch {
		return "llama-cpp";
	}
}

/**
 * Placeholder apiKey so pi lists models when llama-swap has no apiKeys.
 * OpenAI client may send `Authorization: Bearer <this>`; most open local proxies ignore it.
 */
export const NO_AUTH_API_KEY_PLACEHOLDER = "local-no-auth";

/** Whether a successful provider registration has occurred this session. */
let hasRegisteredProvider = false;

function hasTextInputCapability(model: OpenAIModelEntry): boolean {
	if (model.architecture?.input_modalities) {
		return model.architecture.input_modalities.includes("text");
	}

	const id = model.id.toLowerCase();
	return !(id.includes("embedding") || id.includes("embed") || id.includes("audio") || id.includes("asr"));
}

function hasImageCapability(model: OpenAIModelEntry): boolean {
	if (model.architecture?.input_modalities?.includes("image")) return true;

	const capabilities = model.capabilities;
	const objectCapabilities = capabilities && !Array.isArray(capabilities) ? capabilities : undefined;
	if (objectCapabilities?.vision === true) return true;

	if (!model.architecture?.input_modalities && !objectCapabilities?.vision) {
		const id = model.id.toLowerCase();
		return id.includes("vision") || id.includes("multimodal") || id.includes("vl") || id.includes("clip");
	}

	return false;
}

function hasReasoningCapability(model: OpenAIModelEntry, serverType: ServerType): boolean {
	// Local OpenAI-compatible servers often do not expose reasoning metadata even
	// when the loaded chat template/model supports thinking. Mark discovered local
	// chat models as reasoning-capable; compat flags prevent unsupported
	// reasoning_effort/developer-role parameters from being sent.
	if (serverType === "llama-cpp" || serverType === "llama-swap" || serverType === "lmstudio") {
		return true;
	}

	const capabilities = model.capabilities;
	if (Array.isArray(capabilities)) {
		return capabilities.some((capability) => /reason|thinking/i.test(capability));
	}

	const reasoning = capabilities?.reasoning;
	if (reasoning === true) return true;
	if (reasoning && typeof reasoning === "object" && Array.isArray(reasoning.allowed_options)) {
		return reasoning.allowed_options.includes("on") || reasoning.allowed_options.includes("reasoning");
	}

	const id = model.id.toLowerCase();
	return (
		/(?:^|[-_:/.])(r1|qwq)(?:$|[-_:/.])/.test(id) ||
		id.includes("deepseek-r1") ||
		id.includes("qwen3") ||
		id.includes("gpt-oss") ||
		id.includes("magistral") ||
		id.includes("reasoning") ||
		id.includes("thinking")
	);
}

function prefixModelId(model: OpenAIModelEntry, serverName: string): OpenAIModelEntry {
	return {
		...model,
		// Keep original ID for API calls; prefix only the display name.
		name: `${serverName}/${model.name || model.id}`,
	};
}

function localOpenAICompat(serverType: ServerType): ProviderModelConfig["compat"] | undefined {
	if (serverType === "llama-cpp" || serverType === "llama-swap" || serverType === "lmstudio") {
		return {
			supportsStore: false,
			supportsDeveloperRole: false,
			supportsReasoningEffort: false,
			maxTokensField: "max_tokens",
			supportsStrictMode: false,
		};
	}
	return undefined;
}

/**
 * Maps OpenAI model entries to pi provider model definitions.
 */
export function mapOpenAIModelsToPi(
	entries: OpenAIModelEntry[],
	contextByModel: Map<string, number>,
	maxTokensByModel: Map<string, number>,
	serverType: ServerType = "llama-cpp",
): ProviderModelConfig[] {
	return entries
		.filter((model) => hasTextInputCapability(model))
		.map((model) => {
			const contextWindow = resolveContextWindow(model.id, contextByModel);
			const maxTokens = resolveMaxTokens(model.id, maxTokensByModel, contextWindow);
			const name = typeof model.name === "string" && model.name.length > 0 ? model.name : model.id;
			const effectiveServerType = model._piServerType ?? serverType;
			const compat = localOpenAICompat(effectiveServerType);

			return {
				id: model.id,
				name,
				...(model._piBaseUrl ? { baseUrl: model._piBaseUrl } : {}),
				...(compat ? { compat } : {}),
				reasoning: hasReasoningCapability(model, effectiveServerType),
				input: hasImageCapability(model) ? ["text", "image"] : ["text"],
				cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
				contextWindow,
				maxTokens,
			};
		});
}

async function fetchLMStudioModels(baseUrl: string, apiKey?: string): Promise<OpenAIModelEntry[]> {
	try {
		const lmStudioUrl = baseUrl.replace(/\/v1\/?$/, "/api/v1");
		const data = await fetchJsonWithTimeout(`${lmStudioUrl}/models`, apiKey);
		if (hasModelsArray(data)) {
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
	} catch {
		// Fall through to /v1/models.
	}
	return [];
}

async function fetchModelsFromServer(serverConfig: LlamaSwapServerConfig): Promise<OpenAIModelEntry[]> {
	const baseUrl = buildBaseUrl(serverConfig);
	try {
		const serverType = await detectServerTypeFromV1Models(baseUrl, serverConfig.apiKey);
		let entries: OpenAIModelEntry[];

		if (serverType === "lmstudio") {
			entries = await fetchLMStudioModels(baseUrl, serverConfig.apiKey);
			if (entries.length === 0) entries = await fetchModels(baseUrl, serverConfig.apiKey);
		} else {
			entries = await fetchModels(baseUrl, serverConfig.apiKey);
		}

		const serverName =
			serverConfig.name || `${serverConfig.origin.replace(/^https?:\/\//, "").replace(/:\d+$/, "")}-${serverConfig.port}`;
		return entries.map((model) => ({
			...prefixModelId(model, serverName),
			_piBaseUrl: baseUrl,
			_piServerType: serverType,
		}));
	} catch {
		return [];
	}
}

/**
 * Registers the llama-swap provider with the given models.
 */
export function registerLlamaSwapProvider(
	pi: ExtensionAPI,
	config: LlamaSwapServerConfig,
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
 */
export async function refreshProvider(
	pi: ExtensionAPI,
	config: LlamaSwapConfig,
	_options?: { isInitial?: boolean },
): Promise<RefreshResult> {
	const serverResults = await Promise.all(
		config.servers.map(async (serverConfig) => {
			const entries = await fetchModelsFromServer(serverConfig);
			const { contextByModel, maxTokensByModel } = await buildModelLimits(
				entries,
				serverConfig,
				serverConfig.contextOverrides,
			);
			return { entries, contextByModel, maxTokensByModel };
		}),
	);

	const allEntries: OpenAIModelEntry[] = [];
	const allContextByModel = new Map<string, number>();
	const allMaxTokensByModel = new Map<string, number>();

	for (const result of serverResults) {
		allEntries.push(...result.entries);
		for (const [id, ctx] of result.contextByModel) allContextByModel.set(id, ctx);
		for (const [id, tokens] of result.maxTokensByModel) allMaxTokensByModel.set(id, tokens);
	}

	const models = mapOpenAIModelsToPi(allEntries, allContextByModel, allMaxTokensByModel);

	if (hasRegisteredProvider) {
		pi.unregisterProvider(PROVIDER_ID);
	}

	const firstServer = config.servers[0] ?? { origin: "http://127.0.0.1", port: 8080, basePath: "/v1" };
	const baseUrl = buildBaseUrl(firstServer);
	registerLlamaSwapProvider(pi, firstServer, models);

	return { baseUrl, modelCount: models.length };
}
