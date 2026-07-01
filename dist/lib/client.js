/**
 * HTTP client for llama-swap OpenAI-compatible API.
 */
/** Error thrown when llama-swap API request fails. */
export class LlamaSwapClientError extends Error {
    /** HTTP status when the server responded with an error. */
    status;
    /**
     * @param message - Human-readable error description.
     * @param status - Optional HTTP status code.
     */
    constructor(message, status) {
        super(message);
        this.name = "LlamaSwapClientError";
        this.status = status;
    }
}
/**
 * Fetches the model list from llama-swap (`GET {baseUrl}/models`).
 * @param baseUrl - OpenAI API base URL ending in `/v1`.
 * @param apiKey - Optional Bearer token.
 * @param signal - Optional abort signal.
 * @returns Array of model entries from the `data` field.
 * @throws {LlamaSwapClientError} On network or non-2xx responses.
 */
export async function fetchModels(baseUrl, apiKey, signal) {
    const url = `${baseUrl.replace(/\/$/, "")}/models`;
    const headers = {
        Accept: "application/json",
    };
    if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
    }
    const timeoutController = signal ? undefined : new AbortController();
    const timeout = timeoutController ? setTimeout(() => timeoutController.abort(), 3000) : undefined;
    let response;
    try {
        response = await fetch(url, { method: "GET", headers, signal: signal ?? timeoutController?.signal });
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new LlamaSwapClientError(`Cannot reach llama-swap at ${url}: ${msg}`);
    }
    finally {
        if (timeout)
            clearTimeout(timeout);
    }
    if (!response.ok) {
        const body = await response.text().catch(() => "");
        const hint = response.status === 401
            ? " Set apiKey in ~/.pi/agent/pi-llama-swap.json or LLAMA_SWAP_API_KEY."
            : "";
        throw new LlamaSwapClientError(`llama-swap returned ${response.status} ${response.statusText}${body ? `: ${body.slice(0, 200)}` : ""}${hint}`, response.status);
    }
    let payload;
    try {
        payload = (await response.json());
    }
    catch {
        throw new LlamaSwapClientError("Invalid JSON from llama-swap /v1/models");
    }
    if (Array.isArray(payload.data)) {
        return payload.data;
    }
    if (Array.isArray(payload.models)) {
        return payload.models
            .map((model) => ({
            ...model,
            id: model.id || model.model || model.name,
        }))
            .filter((model) => typeof model.id === "string" && model.id.length > 0);
    }
    throw new LlamaSwapClientError("Unexpected /v1/models response: missing data/models array");
}
//# sourceMappingURL=client.js.map