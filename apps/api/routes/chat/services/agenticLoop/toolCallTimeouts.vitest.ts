import { describe, expect, it } from 'vitest';

import { CALL_TIMEOUT_MS } from '../../../../services/mcp/UserMCPClient.js';

import { MCP_LOOP_SLACK_MS, toolCallTimeoutMs } from './toolCallTimeouts.js';
import { DEFAULT_LOOP_BUDGET, TOOL_TIMEOUT_OVERRIDES_MS, type ToolLabel } from './types.js';

const mcpLabel = (kind: 'mcp' | 'managed'): ToolLabel => ({
  serverName: 'Brevo',
  toolName: 'email_campaign_management_get_email_campaigns',
  origin: {
    kind,
    serverId: 'srv',
    remoteToolName: 'email_campaign_management_get_email_campaigns',
  },
});

describe('toolCallTimeoutMs', () => {
  it('waits for a connector call at least as long as the MCP client does (#6456)', () => {
    // Live 16.12.2026: the loop dropped a Brevo call at 20 s while the client
    // would have waited 30 s — the late answer was paid for and thrown away.
    for (const kind of ['mcp', 'managed'] as const) {
      const labels = new Map([['ma7973355__get_email_campaigns', mcpLabel(kind)]]);
      const ms = toolCallTimeoutMs('ma7973355__get_email_campaigns', labels);
      expect(ms).toBe(CALL_TIMEOUT_MS + MCP_LOOP_SLACK_MS);
      expect(ms!).toBeGreaterThan(CALL_TIMEOUT_MS);
    }
  });

  it('keeps named overrides and the generic budget for internal tools', () => {
    const labels = new Map<string, ToolLabel>();
    expect(toolCallTimeoutMs('create_pdf', labels)).toBe(TOOL_TIMEOUT_OVERRIDES_MS.create_pdf);
    expect(toolCallTimeoutMs('web_search', labels)).toBeNull();
    expect(DEFAULT_LOOP_BUDGET.perCallTimeoutMs).toBeLessThan(CALL_TIMEOUT_MS);
  });
});
