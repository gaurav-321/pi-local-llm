/**
 * HTTP client for llama-swap OpenAI-compatible API.
 */
import type { OpenAIModelEntry } from "./types.js";
/** Error thrown when llama-swap API request fails. */
export declare class LlamaSwapClientError extends Error {
    /** HTTP status when the server responded with an error. */
    readonly status?: number;
    /**
     * @param message - Human-readable error description.
     * @param status - Optional HTTP status code.
     */
    constructor(message: string, status?: number);
}
/**
 * Fetches the model list from llama-swap (`GET {baseUrl}/models`).
 * @param baseUrl - OpenAI API base URL ending in `/v1`.
 * @param apiKey - Optional Bearer token.
 * @param signal - Optional abort signal.
 * @returns Array of model entries from the `data` field.
 * @throws {LlamaSwapClientError} On network or non-2xx responses.
 */
export declare function fetchModels(baseUrl: string, apiKey?: string, signal?: AbortSignal): Promise<OpenAIModelEntry[]>;
