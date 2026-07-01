/**
 * Shared types for the pi llama-swap extension.
 */
/** Single llama-swap server configuration. */
export interface LlamaSwapServerConfig {
    /** Origin without path, e.g. `http://127.0.0.1`. */
    origin: string;
    /** TCP port (1–65535). */
    port: number;
    /** OpenAI API path prefix (default `/v1`). */
    basePath?: string;
    /** Optional API key sent as Bearer when set. */
    apiKey?: string;
    /** Optional name for this server (used as provider prefix). */
    name?: string;
    /** Per-model context window overrides (model id -> tokens). */
    contextOverrides?: Record<string, number>;
}
/** Persisted connection settings for multiple llama-swap servers. */
export interface LlamaSwapConfig {
    /** Array of server configurations. */
    servers: LlamaSwapServerConfig[];
}
/** OpenAI-compatible model entry from GET /v1/models. */
export interface OpenAIModelEntry {
    id: string;
    name?: string;
    architecture?: {
        input_modalities?: string[];
    };
    capabilities?: string[] | {
        vision?: boolean;
        reasoning?: boolean | {
            allowed_options?: string[];
        };
    };
    context_length?: number | string;
    max_context_length?: number | string;
    context_window?: number | string;
    output_length?: number | string;
    max_tokens?: number | string;
    meta?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
    /** Internal: Pi API endpoint for this discovered model. */
    _piBaseUrl?: string;
    /** Internal: detected server flavor for this discovered model. */
    _piServerType?: "llama-cpp" | "llama-swap" | "lmstudio" | "unknown";
    [key: string]: unknown;
}
/** OpenAI-compatible models list response. */
export interface OpenAIModelsListResponse {
    object?: string;
    data: OpenAIModelEntry[];
}
/** Result of a provider refresh attempt. */
export interface RefreshResult {
    baseUrl: string;
    modelCount: number;
    error?: string;
}
