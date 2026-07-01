/**
 * Load llama-swap extension configuration from ~/.pi/agent/pi-llama-swap.json.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import { defaultServerConfig, mergeServerConfig, parsePortArg, parseUrlArg } from "./url.js";
import type { LlamaSwapConfig, LlamaSwapServerConfig } from "./types.js";

const CONFIG_FILENAME = "pi-llama-swap.json";

/**
 * Path to the config file under `~/.pi/agent/`.
 * @returns Absolute path to pi-llama-swap.json.
 */
export function configPath(): string {
	return join(homedir(), ".pi", "agent", CONFIG_FILENAME);
}

/**
 * Reads and parses the config file if it exists.
 * @param path - File path to read.
 * @returns Parsed config or null when missing.
 */
async function readConfigFile(path: string): Promise<Partial<LlamaSwapConfig> | null> {
	try {
		const raw = await readFile(path, "utf8");
		return JSON.parse(raw) as Partial<LlamaSwapConfig>;
	} catch (err) {
		if ((err as NodeJS.ErrnoException).code === "ENOENT") {
			return null;
		}
		throw err;
	}
}

/**
 * Validates and normalizes a single server config from disk.
 * @param raw - Partial server config from JSON.
 * @returns Normalized server config fragment.
 */
function normalizeServer(raw: Partial<LlamaSwapServerConfig>): Partial<LlamaSwapServerConfig> {
	const out: Partial<LlamaSwapServerConfig> = {};
	if (typeof raw.origin === "string" && raw.origin.trim()) {
		out.origin = raw.origin.trim();
	}
	if (typeof raw.port === "number" && Number.isInteger(raw.port) && raw.port >= 1 && raw.port <= 65535) {
		out.port = raw.port;
	}
	if (typeof raw.basePath === "string" && raw.basePath.trim()) {
		out.basePath = raw.basePath.trim();
	}
	if (typeof raw.apiKey === "string" && raw.apiKey.length > 0) {
		out.apiKey = raw.apiKey;
	}
	if (typeof raw.name === "string" && raw.name.trim()) {
		out.name = raw.name.trim();
	}
	if (raw.contextOverrides && typeof raw.contextOverrides === "object") {
		const overrides: Record<string, number> = {};
		for (const [model, size] of Object.entries(raw.contextOverrides)) {
			if (typeof size === "number" && Number.isInteger(size) && size > 0) {
				overrides[model] = size;
			}
		}
		if (Object.keys(overrides).length > 0) {
			out.contextOverrides = overrides;
		}
	}
	return out;
}

/**
 * Validates and normalizes raw config array from disk.
 * @param raw - Partial config array from JSON.
 * @returns Normalized config array.
 */
function normalizeServers(
	raw: Partial<LlamaSwapServerConfig>[],
	defaults: LlamaSwapServerConfig,
	rootContextOverrides?: Record<string, number>,
): LlamaSwapServerConfig[] {
	return raw.map((server) => {
		const normalized = normalizeServer(server);
		return mergeServerConfig(defaults, {
			...normalized,
			contextOverrides: {
				...(rootContextOverrides ?? {}),
				...(normalized.contextOverrides ?? {}),
			},
		});
	});
}

/**
 * Applies environment variable overrides to a single server config (highest precedence).
 * @param serverConfig - Server config.
 * @returns Server config with env overrides applied.
 */
export function applyEnvOverridesToServer(serverConfig: LlamaSwapServerConfig): LlamaSwapServerConfig {
	let result = { ...serverConfig };

	const urlEnv = process.env.LLAMA_SWAP_URL?.trim();
	if (urlEnv) {
		const parsed = parseUrlArg(urlEnv);
		result = mergeServerConfig(result, {
			origin: parsed.origin,
			...(parsed.port !== undefined ? { port: parsed.port } : {}),
			...(parsed.basePath !== undefined ? { basePath: parsed.basePath } : {}),
		});
	}

	const portEnv = process.env.LLAMA_SWAP_PORT?.trim();
	if (portEnv) {
		result = mergeServerConfig(result, { port: parsePortArg(portEnv) });
	}

	const keyEnv = process.env.LLAMA_SWAP_API_KEY?.trim();
	if (keyEnv) {
		result = mergeServerConfig(result, { apiKey: keyEnv });
	}

	return result;
}

/**
 * Loads config: defaults, optional ~/.pi/agent/pi-llama-swap.json, then env overrides.
 * @returns Effective connection settings with servers array.
 */
export async function loadConfig(): Promise<LlamaSwapConfig> {
	const defaultServer = defaultServerConfig();
	let config: LlamaSwapConfig = { servers: [defaultServer] };

	const file = await readConfigFile(configPath());
	if (file) {
		const rootContextOverrides = normalizeServer(file as Partial<LlamaSwapServerConfig>).contextOverrides;
		if (file.servers && Array.isArray(file.servers)) {
			config.servers = normalizeServers(file.servers, defaultServer, rootContextOverrides);
		} else {
			// Backward compatibility: single server config merged with defaults.
			config.servers = [mergeServerConfig(defaultServer, normalizeServer(file as Partial<LlamaSwapServerConfig>))];
		}
	}

	if (config.servers.length === 0) {
		config.servers = [defaultServer];
	}

	// Apply env overrides to all servers
	config.servers = config.servers.map(applyEnvOverridesToServer);

	return config;
}

/**
 * Updates the context-overrides map for a model in the config file.
 * @param model - Model id to set or clear.
 * @param ctxSize - Context size in tokens, or undefined to remove the override.
 */
export async function saveContextOverride(model: string, ctxSize: number | undefined): Promise<void> {
	const path = configPath();
	let current: Record<string, unknown> = {};
	try {
		const raw = await readFile(path, "utf8");
		current = JSON.parse(raw) as Record<string, unknown>;
	} catch (err) {
		if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
	}

	const currentOverrides = current.contextOverrides;
	const overrides: Record<string, number> =
		currentOverrides && typeof currentOverrides === "object" && !Array.isArray(currentOverrides)
			? { ...(currentOverrides as Record<string, number>) }
			: {};
	if (ctxSize === undefined) {
		delete overrides[model];
	} else {
		overrides[model] = ctxSize;
	}

	current.contextOverrides = overrides;
	await mkdir(join(homedir(), ".pi", "agent"), { recursive: true });
	await writeFile(path, JSON.stringify(current, null, 2), "utf8");
}
