import { type McpAppSandboxConfig } from '@assistant-ui/react';

/**
 * MCP widgets render inside an iframe from a shim host. By default that host
 * is assistant-ui's `*.scf.auiusercontent.com`, a third party that sees the IP
 * address and time of every widget view. Our instances load the shim from our
 * own domain instead, served by the prod host (Salt `gruenerator-docker`).
 *
 * The salt is fixed so each origin maps to exactly one shim hostname, which a
 * plain certificate covers; a random salt would need wildcard DNS and TLS.
 * Widgets stay isolated from the app (a different site), but share one origin
 * with each other. That holds because only system MCP tools render widgets.
 *
 * Origins Salt has no certificate for (local development) keep the default.
 * The hostnames per origin are pinned in mcpShim.vitest.tsx.
 */
export const MCP_SHIM_DOMAIN = 'gruenerator-usercontent.eu';
export const MCP_SHIM_SALT = 'gruenerator';

const MCP_SHIM_ORIGINS: ReadonlySet<string> = new Set([
  'https://gruenerator.eu',
  'https://beta.gruenerator.eu',
  'https://bgst.gruenerator.eu',
  'tauri://localhost',
  'http://tauri.localhost',
]);

export function mcpShimSandbox(origin: string): McpAppSandboxConfig | null {
  if (!MCP_SHIM_ORIGINS.has(origin)) return null;
  return { unsafeShimDomain: MCP_SHIM_DOMAIN, salt: MCP_SHIM_SALT };
}
