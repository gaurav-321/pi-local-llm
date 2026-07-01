/**
 * URL parsing and base URL construction for llama-swap endpoints.
 */
import type { LlamaSwapServerConfig } from "./types.js";
/**
 * Returns default llama-swap server connection settings.
 * @returns Fresh default server config object.
 */
export declare function defaultServerConfig(): LlamaSwapServerConfig;
/**
 * Normalizes a URL pathname into an OpenAI API base path ending in `/v1`.
 * @param pathname - Path from a parsed URL.
 * @returns Normalized base path (leading slash, no trailing slash).
 */
export declare function normalizeBasePath(pathname: string): string;
/**
 * Builds llama-swap server origin (`{scheme}://{host}:{port}`) without API path.
 * @param serverConfig - Server connection settings.
 * @returns Root server URL for endpoints like `/running`.
 */
export declare function buildServerOrigin(serverConfig: LlamaSwapServerConfig): string;
/**
 * Builds the OpenAI API base URL (`{origin}:{port}{basePath}`) from server config.
 * @param serverConfig - Server connection settings with origin, port, and optional basePath.
 * @returns Normalized base URL without trailing slash.
 */
export declare function buildBaseUrl(serverConfig: LlamaSwapServerConfig): string;
/**
 * Parses a `/llama-swap-url` argument into origin, optional port, and API base path.
 * @param arg - User input (scheme+host, host only, or URL with optional path).
 * @returns Parsed connection fields.
 * @throws {Error} When the argument is empty or not a valid URL.
 */
export declare function parseUrlArg(arg: string): {
    origin: string;
    port?: number;
    basePath?: string;
};
/**
 * Parses a `/llama-swap-port` argument into a valid port number.
 * @param arg - Port string (1–65535).
 * @returns Valid port number.
 * @throws {Error} When the port is missing or invalid.
 */
export declare function parsePortArg(arg: string): number;
/**
 * Merges a partial server config update into an existing server config.
 * @param current - Current server settings.
 * @param partial - Fields to update.
 * @returns New server config object.
 */
export declare function mergeServerConfig(current: LlamaSwapServerConfig, partial: Partial<LlamaSwapServerConfig>): LlamaSwapServerConfig;
