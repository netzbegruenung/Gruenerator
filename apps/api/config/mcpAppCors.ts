/**
 * CORS for the MCP sharepic widget.
 *
 * The widget runs in the sandbox iframe of an MCP host and loads fonts
 * (`/api/fonts`) and signed photos (`/api/thumbs`) from here. `@font-face` and
 * `crossOrigin` images need `Access-Control-Allow-Origin`; the strict allowlist
 * would answer the sandbox origin with 403. Both paths are already readable
 * without a session, so this only lets the two sandbox domains read them from
 * script — no credentials, no other origin. Mirrors `$mcp_app_origin` in
 * `apps/web/Dockerfile`.
 *
 * Measured 10.12.2026: Claude `https://<hash>.claudemcpcontent.com`, ChatGPT
 * `https://mcp-endpoint-<hash>.web-sandbox.oaiusercontent.com`.
 */

import cors from 'cors';

export const MCP_APP_SANDBOX_ORIGIN =
  /^https:\/\/[a-z0-9-]+\.(?:claudemcpcontent\.com|web-sandbox\.oaiusercontent\.com)$/;

export function isMcpAppSandboxOrigin(origin: string | undefined): origin is string {
  return !!origin && MCP_APP_SANDBOX_ORIGIN.test(origin);
}

/** Paths the widget reads without a session. */
export const MCP_APP_CORS_PATHS = ['/api/fonts/', '/api/thumbs/'] as const;

export function isMcpAppCorsPath(path: string): boolean {
  return MCP_APP_CORS_PATHS.some((prefix) => path.startsWith(prefix));
}

/** Mounted only for a sandbox origin (`isMcpAppSandboxOrigin`); reflects it. */
export const mcpAppCors = cors({
  origin: (origin, callback) => callback(null, isMcpAppSandboxOrigin(origin)),
  credentials: false,
  methods: ['GET', 'HEAD'],
});
