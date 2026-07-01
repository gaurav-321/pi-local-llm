/**
 * Pi extension entry: llama-swap provider with dynamic model discovery.
 *
 * Usage: pi -e /path/to/pi-llama-swap
 *
 * Config (optional): ~/.pi/agent/pi-llama-swap.json overrides defaults.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
/**
 * Pi extension factory (async for model discovery before startup).
 * @param pi - Extension API instance.
 */
export default function llamaSwapExtension(pi: ExtensionAPI): Promise<void>;
