/**
 * Load llama-swap extension configuration from ~/.pi/agent/pi-llama-swap.json.
 */
import type { LlamaSwapConfig, LlamaSwapServerConfig } from "./types.js";
/**
 * Path to the config file under `~/.pi/agent/`.
 * @returns Absolute path to pi-llama-swap.json.
 */
export declare function configPath(): string;
/**
 * Applies environment variable overrides to a single server config (highest precedence).
 * @param serverConfig - Server config.
 * @returns Server config with env overrides applied.
 */
export declare function applyEnvOverridesToServer(serverConfig: LlamaSwapServerConfig): LlamaSwapServerConfig;
/**
 * Loads config: defaults, optional ~/.pi/agent/pi-llama-swap.json, then env overrides.
 * @returns Effective connection settings with servers array.
 */
export declare function loadConfig(): Promise<LlamaSwapConfig>;
/**
 * Updates the context-overrides map for a model in the config file.
 * @param model - Model id to set or clear.
 * @param ctxSize - Context size in tokens, or undefined to remove the override.
 */
export declare function saveContextOverride(model: string, ctxSize: number | undefined): Promise<void>;
