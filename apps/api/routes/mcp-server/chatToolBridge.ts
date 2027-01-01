/**
 * Republishes the chat agentic-loop tools (ai-SDK `tool()` factories) as MCP
 * tools with a neutral context. The chat factories fail safe here by design:
 * their SSE-confirm branches are threadId-gated and return a clean error when
 * threadId is null — those actions get MCP-native `overrides` (mcpMutations.ts).
 */
import { z } from 'zod';

import { APP_BASE_URL } from '../../config/mcpServer.js';
import { Sentry } from '../../lib/sentry.js';
import { createLogger } from '../../utils/logger.js';

import type { UserLocale } from '../../agents/langgraph/ChatGraph/types.js';
import type { PersonalToolCtx } from '../chat/agents/personalDataTools.js';
import type { SourceRegistry } from '../chat/services/agenticLoop/sourceRegistry.js';
import type { SSEWriter } from '../chat/services/sseHelpers.js';
import type { McpServer } from '@modelcontextprotocol/server';
import type { Tool } from 'ai';

const noopRegistry: SourceRegistry = {
  register: () => '',
  seedCarried: () => {},
  seedAttached: () => '',
  note: () => {},
  getResults: () => [],
  renderAll: () => '',
  renderReference: () => '',
  getCitations: () => [],
  size: 0,
  carriedSize: 0,
  freshSize: 0,
};

// No personal-data tool reaches an sse call without a threadId; this only
// satisfies the ctx shape.
const noopSse = {
  send: () => {},
  sendRaw: () => {},
  end: () => {},
  isEnded: () => true,
} as unknown as SSEWriter;

/**
 * The factories read only `state.agentConfig.userId` and `state.userLocale`
 * on paths reachable without a threadId, so the skeleton state is a true
 * boundary cast. `userLocale` gates the system collections
 * (`collectionsForLocale`) — without it every MCP client is a de-DE user.
 */
export function makeMcpPersonalCtx(userId: string, userLocale: UserLocale): PersonalToolCtx {
  return {
    state: {
      agentConfig: { userId },
      userLocale,
      confirmMode: 'mcp',
    } as unknown as PersonalToolCtx['state'],
    sse: noopSse,
    threadId: null,
    sourceRegistry: noopRegistry,
  };
}

const log = createLogger('McpToolBridge');

/** Relative SPA paths (`/office/…`, `/boards/…`) are useless outside the app. */
export function absolutizeUrl(url: string): string {
  return url.startsWith('/') ? `${APP_BASE_URL}${url}` : url;
}

interface ResultRowLike {
  title?: string;
  url?: string;
  snippet?: string;
  type?: string;
  ref?: string;
  /** `read_artifact`/`edit_artifact` arguments; the chat model reads them off
   *  the JSON, here they would otherwise be dropped from the markdown. */
  id?: string;
  kind?: string;
}

function formatRows(rows: ResultRowLike[]): string {
  return rows
    .map((r) => {
      const parts = [`**${r.title ?? '(ohne Titel)'}**`];
      if (r.type) parts.push(`(${r.type})`);
      if (r.snippet) parts.push(`— ${r.snippet}`);
      if (r.url) parts.push(`— ${absolutizeUrl(r.url)}`);
      if (r.ref) parts.push(`[ref: ${r.ref}]`);
      if (r.id && r.kind) parts.push(`[kind: ${r.kind}, id: ${r.id}]`);
      return `- ${parts.join(' ')}`;
    })
    .join('\n');
}

/** Recursively absolutize url/href-ish string fields for the JSON fallback. */
function absolutizeDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(absolutizeDeep);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] =
        (k === 'url' || k === 'href') && typeof v === 'string'
          ? absolutizeUrl(v)
          : absolutizeDeep(v);
    }
    return out;
  }
  return value;
}

/**
 * Render a chat-tool return value as MCP text content. Known shapes
 * (`{error}`, `{needsConfirmation,note}`, `{ok,note}`, `{results:[…]}`) get
 * markdown; everything else falls back to pretty JSON.
 */
export function formatToolResult(result: unknown): { text: string; isError: boolean } {
  if (result == null) return { text: 'Kein Ergebnis.', isError: true };
  if (typeof result === 'string') return { text: result, isError: false };

  const r = result as Record<string, unknown>;
  if (typeof r.error === 'string') return { text: r.error, isError: true };
  // Search executors signal failure with `error: true` + `message`.
  if (r.error === true) {
    return {
      text: typeof r.message === 'string' ? r.message : 'Anfrage fehlgeschlagen.',
      isError: true,
    };
  }
  if (r.needsConfirmation === true && typeof r.note === 'string') {
    return { text: `⚠️ Bestätigung erforderlich: ${r.note}`, isError: false };
  }
  if (typeof r.note === 'string' && r.ok === true) return { text: r.note, isError: false };
  if (Array.isArray(r.results)) {
    const rows = r.results as ResultRowLike[];
    if (rows.length === 0) return { text: 'Keine Treffer.', isError: false };
    return { text: formatRows(rows), isError: false };
  }
  return { text: JSON.stringify(absolutizeDeep(result), null, 2), isError: false };
}

export interface RegisterAiToolOptions {
  /** MCP-tuned description; defaults to the chat tool's description. */
  description?: string;
  /** Required: directory review rejects tools without a `title` annotation. */
  title: string;
  /** Narrow (or extend, together with `extraShape`) the `action` enum. */
  actions?: [string, ...string[]];
  /** Additional input fields (e.g. `query` for the notebooks search action). */
  extraShape?: Record<string, z.ZodType>;
  /** MCP-native handlers keyed by action — intercepted before the chat tool runs. */
  overrides?: Record<string, (args: Record<string, unknown>) => Promise<unknown>>;
  readOnly?: boolean;
  /**
   * Annotation `destructiveHint` for a write tool. Defaults to `!readOnly`;
   * set `false` for tools that only add (create, append) and never change or
   * remove what exists.
   */
  destructive?: boolean;
  /** Tool talks to an external service (annotation `openWorldHint`). */
  openWorld?: boolean;
}

export function registerAiTool(
  server: McpServer,
  name: string,
  aiTool: Tool,
  opts: RegisterAiToolOptions
): void {
  // Zod 4 legt `superRefine` (find_content) in das Objekt selbst, statt es in
  // ZodEffects zu wickeln — die Form steht also direkt an `.shape`.
  const schema = aiTool.inputSchema as z.ZodObject<Record<string, z.ZodType>>;
  const shape: Record<string, z.ZodType> = { ...schema.shape, ...(opts.extraShape ?? {}) };
  if (opts.actions) {
    // Action lists have no compile-time link to the chat tool's enum — catch
    // drift at registration. Extra actions need an override implementing them.
    const original = schema.shape.action;
    if (original instanceof z.ZodEnum) {
      const known = new Set<string>(original.options as string[]);
      for (const action of opts.actions) {
        if (!known.has(action) && !opts.overrides?.[action]) {
          throw new Error(`MCP tool ${name}: action "${action}" has no implementation`);
        }
      }
    }
    shape.action = z.enum(opts.actions);
  }

  server.registerTool(
    name,
    {
      title: opts.title,
      description:
        opts.description ??
        (typeof aiTool.description === 'string' ? aiTool.description : undefined) ??
        name,
      inputSchema: shape,
      annotations: {
        readOnlyHint: opts.readOnly ?? false,
        destructiveHint: opts.readOnly ? false : (opts.destructive ?? true),
        openWorldHint: opts.openWorld ?? false,
      },
    },
    async (args: Record<string, unknown>) => {
      let raw: unknown;
      try {
        const action = typeof args.action === 'string' ? args.action : null;
        const override = action ? opts.overrides?.[action] : undefined;
        raw = override
          ? await override(args)
          : await aiTool.execute!(args, {
              toolCallId: `mcp-${name}`,
              messages: [],
              context: undefined,
            });
      } catch (err) {
        // Never leak raw driver/service errors (e.g. Postgres uuid-cast noise
        // from hallucinated ids) to external MCP clients.
        log.error(`tool ${name} failed:`, err);
        Sentry.captureException(err, { tags: { mcp_tool: name } });
        raw = { error: 'Aktion fehlgeschlagen — prüfe die übergebenen IDs.' };
      }
      const { text, isError } = formatToolResult(raw);
      return { content: [{ type: 'text' as const, text }], ...(isError ? { isError } : {}) };
    }
  );
}
