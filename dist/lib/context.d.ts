/**
 * Resolve per-model context windows from llama-swap HTTP APIs only.
 */
import type { LlamaSwapServerConfig, OpenAIModelEntry } from "./types.js";
/** Default context when llama-swap APIs do not report one (256K). */
export declare const DEFAULT_CONTEXT_WINDOW = 262144;
/**
 * Extracts context length from a /v1/models entry (top-level or nested metadata).
 * @param entry - Model object from llama-swap.
 * @returns Context window in tokens, or undefined.
 */
export declare function extractContextFromModelEntry(entry: OpenAIModelEntry): number | undefined;
/**
 * Extracts max output tokens from a /v1/models entry when present.
 * @param entry - Model object from llama-swap.
 * @returns Max output tokens or undefined.
 */
export declare function extractMaxTokensFromModelEntry(entry: OpenAIModelEntry): number | undefined;
/**
 * Parses `-c` or `--ctx-size` from a llama-server command string.
 * @param cmd - Shell command (may span multiple lines).
 * @returns Context size in tokens, or undefined.
 */
export declare function parseContextFromCmd(cmd: string): number | undefined;
/**
 * Builds per-model context and max-token maps from /v1/models response.
 * @param entries - Models from GET /v1/models.
 * @param overrides - User overrides (model id -> context tokens).
 * @returns Context and max-token maps keyed by model id.
 */
export declare function buildModelLimits(entries: OpenAIModelEntry[], _config: LlamaSwapServerConfig, overrides?: Record<string, number>): Promise<{
    contextByModel: Map<string, number>;
    maxTokensByModel: Map<string, number>;
}>;
/**
 * Resolves context window for a model id from llama-swap APIs, else default 256K.
 * @param modelId - Model identifier.
 * @param contextByModel - Resolved context map.
 * @returns Context window in tokens.
 */
export declare function resolveContextWindow(modelId: string, contextByModel: Map<string, number>): number;
/**
 * Resolves max output tokens for a model id.
 * @param modelId - Model identifier.
 * @param maxTokensByModel - Resolved max-token map.
 * @param contextWindow - Model context window.
 * @returns Max output tokens.
 */
export declare function resolveMaxTokens(modelId: string, maxTokensByModel: Map<string, number>, contextWindow: number): number;
