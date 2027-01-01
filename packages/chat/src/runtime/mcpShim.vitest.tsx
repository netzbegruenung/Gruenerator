import { waitFor } from '@testing-library/react';
import { SafeContentFrame } from 'safe-content-frame';
import { describe, expect, it } from 'vitest';

import { MCP_SHIM_DOMAIN, MCP_SHIM_SALT, mcpShimSandbox } from './mcpShim';

const PRODUCT = 'assistant-ui-mcp-app';

// The hostnames Salt serves the shim on (letsencrypt domainset and DNS of the
// prod host). A change here means a Salt change before this code may ship.
const SALT_HOSTNAMES: Record<string, string> = {
  'https://gruenerator.eu':
    '2a23admhycgjw30qklvb45c67pliroid2vvdcbdzkliq8tcjwy-h184756.gruenerator-usercontent.eu',
  'https://beta.gruenerator.eu':
    '4c6f0e7r4oprp6l1o5f7vxi5obu9id1eljmx6gheczu98px4qd-h184756.gruenerator-usercontent.eu',
  'https://bgst.gruenerator.eu':
    '4vu09gc7vv82tqbpulq442z19ddoydxm8il9bzjegb676wf982-h184756.gruenerator-usercontent.eu',
  'tauri://localhost':
    '3esqa43s0pdo84wev3eyee8ltvu3dn4b8fkqujq4wizpi64mc6-h184756.gruenerator-usercontent.eu',
  'http://tauri.localhost':
    '0fodeaboqeukfkb8tjefej0a4lnfn5digtq4uiz9nsul8cly7h-h184756.gruenerator-usercontent.eu',
};

// safe-content-frame's computeOriginHash, which the library does not export.
async function shimHostname(origin: string): Promise<string> {
  const enc = new TextEncoder();
  const sep = enc.encode('$@#|');
  const parts = [enc.encode(PRODUCT), sep, enc.encode(MCP_SHIM_SALT), sep, enc.encode(origin)];
  const combined = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    combined.set(p, offset);
    offset += p.length;
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', combined));
  const big = digest.reduce((acc, b) => BigInt(256) * acc + BigInt(b), BigInt(0));
  const hash = big.toString(36).padStart(50, '0').slice(0, 50);
  return `${hash}-h184756.${MCP_SHIM_DOMAIN}`;
}

describe('mcpShimSandbox', () => {
  it('routes the instances to the self-hosted shim with a fixed salt', () => {
    for (const origin of Object.keys(SALT_HOSTNAMES)) {
      expect(mcpShimSandbox(origin)).toEqual({
        unsafeShimDomain: MCP_SHIM_DOMAIN,
        salt: MCP_SHIM_SALT,
      });
    }
  });

  it('keeps the default shim for origins Salt has no certificate for', () => {
    expect(mcpShimSandbox('http://localhost:3000')).toBeNull();
    expect(mcpShimSandbox('https://evil.example')).toBeNull();
  });

  it('matches the hostnames Salt serves', async () => {
    for (const [origin, hostname] of Object.entries(SALT_HOSTNAMES)) {
      expect(await shimHostname(origin)).toBe(hostname);
    }
  });

  it('computes the same hostname as the installed safe-content-frame', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const scf = new SafeContentFrame(PRODUCT, {
      salt: MCP_SHIM_SALT,
      unsafeShimDomain: MCP_SHIM_DOMAIN,
    });
    void scf.renderHtml('<p>x</p>', container).catch(() => {});
    const iframe = await waitFor(() => {
      const el = container.querySelector('iframe');
      expect(el?.src).toBeTruthy();
      return el as HTMLIFrameElement;
    });
    expect(new URL(iframe.src).hostname).toBe(await shimHostname(window.location.origin));
  });
});
