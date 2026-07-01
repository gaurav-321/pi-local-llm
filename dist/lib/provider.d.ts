/**
 * Pi provider registration and model list refresh for llama-swap.
 */
import type { ExtensionAPI, ProviderModelConfig } from "@earendil-works/pi-coding-agent";
import type { LlamaSwapConfig, LlamaSwapServerConfig, OpenAIModelEntry, RefreshResult } from "./types.js";
export declare const PROVIDER_ID = "llama-swap";
/** Detected server types. */
export type ServerType = "llama-cpp" | "llama-swap" | "lmstudio" | "unknown";
/**
 * Placeholder apiKey so pi lists models when llama-swap has no apiKeys.
 * OpenAI client may send `Authorization: Bearer <this>`; most open local proxies ignore it.
 */
export declare const NO_AUTH_API_KEY_PLACEHOLDER = "local-no-auth";
/**
 * Maps OpenAI model entries to pi provider model definitions.
 */
export declare function mapOpenAIModelsToPi(entries: OpenAIModelEntry[], contextByModel: Map<string, number>, maxTokensByModel: Map<string, number>, serverType?: ServerType): ProviderModelConfig[];
/**
 * Registers the llama-swap provider with the given models.
 */
export declare function registerLlamaSwapProvider(pi: ExtensionAPI, config: LlamaSwapServerConfig, models: ProviderModelConfig[]): void;
/**
 * Fetches models from all configured servers and registers a unified provider.
 */
export declare function refreshProvider(pi: ExtensionAPI, config: LlamaSwapConfig, _options?: {
    isInitial?: boolean;
}): Promise<RefreshResult>;
