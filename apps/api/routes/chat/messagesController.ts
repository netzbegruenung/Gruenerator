/**
 * Chat Messages Controller
 * CRUD operations for chat messages
 */

import {
  notebookAnswerModeReasonSchema,
  notebookResolvedAnswerModeSchema,
  notebookSourceRefSchema,
  notebookSourceTierSchema,
  persistedConfirmActionSchema,
  recipesUsedSchema,
  type NotebookAnswerModeReason,
  type NotebookResolvedAnswerMode,
  type RecipeUsed,
  type NotebookSourceTier,
  type PersistedConfirmAction,
} from '@gruenerator/contracts';
import { z } from 'zod';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { resumableStreams } from '../../services/chat/resumableStreams.js';
import { markGroupAsRead } from '../../services/notifications/NotificationService.js';
import { removePageMarkerLines } from '../../services/OcrService/pageMarkers.js';
import { createAuthenticatedRouter } from '../../utils/keycloak/index.js';
import { createLogger } from '../../utils/logger.js';
import { ThreadId, UserId } from '../../utils/types/branded.js';

import { pendingActionStore } from './services/pendingActionStore.js';
import { withImageProxy } from './services/searchImagePayload.js';
import { dropDeadCanvasStamps } from './services/sharepicCanvasStamps.js';
import { canAccessThread, isThreadOwner } from './services/threadAccessService.js';
import { type MentionChip, persistedMentionChipsSchema } from './services/threadMentionRefs.js';
import { getUser } from './services/threadPersistenceService.js';

import type { WebImageResult } from '../../agents/langgraph/ChatGraph/types.js';

const log = createLogger('MessagesController');
const router = createAuthenticatedRouter();

/** F0: persisted chip type of a notebook document handed over from the reader. */
const NOTEBOOK_SOURCE_CONTENT_TYPE = 'application/x-gruenerator-notebook-source';

const persistedNotebookSourcesSchema = z.array(
  z.object({ ref: notebookSourceRefSchema, title: z.string().nullable() })
);

/**
 * The reader chips of a user message (`notebookSources` in its metadata,
 * written by streamContext) as display attachments — the same shape the
 * uploaded-file attachments take, so the client restores them as chips.
 */
function notebookSourceAttachments(meta: Record<string, unknown>) {
  const parsed = persistedNotebookSourcesSchema.safeParse(meta.notebookSources);
  if (!parsed.success) return [];
  return parsed.data.map(({ ref, title }) => ({
    id: `notebook-source-${'documentId' in ref ? ref.documentId : `${ref.collectionId}:${ref.sourceUrl}`}`,
    name: title ?? 'Notebook-Dokument',
    contentType: NOTEBOOK_SOURCE_CONTENT_TYPE,
    preview: '',
    truncated: false,
  }));
}

/** F0: chip content types the client renders for a restored mention chip. */
const MENTION_CHIP_CONTENT_TYPES: Record<MentionChip['kind'], string> = {
  text: 'application/x-gruenerator-datei-text',
  doc: 'application/x-gruenerator-collab-doc',
  link: 'application/x-gruenerator-webpage',
};

/** The @doc / saved-text / @link chips of a user message (`mentionChips` in its
 *  metadata, written by streamContext), restored like the reader chips. */
function mentionChipAttachments(meta: Record<string, unknown>) {
  const parsed = persistedMentionChipsSchema.safeParse(meta.mentionChips);
  if (!parsed.success) return [];
  return parsed.data.map(({ kind, id, title }) => ({
    id: `mention-${kind}-${id}`,
    name: title,
    contentType: MENTION_CHIP_CONTENT_TYPES[kind],
    preview: '',
    truncated: false,
  }));
}

/**
 * Persisted image hits → render-ready payloads with a fresh proxy handle.
 *
 * Validates rather than casts: these rows were written by an older build in the
 * general case, and an entry without a usable URL would render as a tile with
 * `undefined` in its `src`.
 */
function rehydrateSearchImages(raw: unknown[]): unknown[] {
  const images: WebImageResult[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const { url, title, domain } = entry as Record<string, unknown>;
    if (typeof url !== 'string' || url.trim().length === 0) continue;
    images.push({
      url,
      title: typeof title === 'string' ? title : '',
      domain: typeof domain === 'string' ? domain : '',
    });
  }
  return images.map(withImageProxy);
}

/**
 * Offene Bestätigungskarten, deren Redis-Eintrag weg ist, in der Antwort als
 * `expired` stempeln (#6838) — sonst zeigt der Reload eine Karte, deren Knöpfe
 * ins Leere führen. Bewusst nur ein Lesezeit-Stempel in der Antwort, kein
 * DB-Schreibzugriff im GET: klickt die Person trotzdem auf die Karte, stempelt
 * der 404-Pfad des confirmController durable nach. Ein Redis-Aussetzer
 * (getStrict wirft) lässt die Karte offen, statt sie fälschlich abzulaufen.
 */
async function stampExpiredConfirmActions(
  messages: Array<{ metadata?: { confirmActions?: PersistedConfirmAction[] } }>,
  threadId: string
): Promise<void> {
  const open: PersistedConfirmAction[] = [];
  for (const message of messages) {
    for (const card of message.metadata?.confirmActions ?? []) {
      if (card.status === 'open') open.push(card);
    }
  }
  if (open.length === 0) return;
  const lookups = await Promise.all(
    open.map((card) => pendingActionStore.getStrict(threadId, card.actionId).catch(() => undefined))
  );
  open.forEach((card, i) => {
    if (lookups[i] === null) card.status = 'expired';
  });
}

router.get('/', async (req, res) => {
  try {
    const threadId = req.query.threadId as string;
    const user = getUser(req);

    if (!threadId) {
      return res.status(400).json({ error: 'Thread ID is required' });
    }

    if (!user?.id) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const postgres = getPostgresInstance();

    if (!(await canAccessThread(ThreadId(threadId), UserId(user.id)))) {
      return res.status(404).json({ error: 'Thread not found' });
    }

    // Opening a thread settles its team-chat notification bundle (no-op for
    // threads without one). Fire and forget.
    markGroupAsRead(`group-chat:${threadId}`, user.id).catch((err: unknown) =>
      log.warn('Failed to mark team chat notifications read', {
        threadId,
        error: err instanceof Error ? err.message : String(err),
      })
    );

    const messages = await postgres.query(
      `SELECT cm.id, cm.thread_id, cm.role, cm.content, cm.tool_calls, cm.tool_results, cm.user_id, cm.status, cm.created_at,
              p.display_name as sender_name,
              COALESCE(
                (
                  SELECT json_agg(
                    json_build_object(
                      'id', cta.id,
                      'name', cta.name,
                      'contentType', cta.mime_type,
                      'preview', LEFT(COALESCE(cta.extracted_text, ''), 2000),
                      'truncated', CHAR_LENGTH(COALESCE(cta.extracted_text, '')) > 2000,
                      'size', cta.size_bytes,
                      'pageCount', cta.page_count
                    ) ORDER BY cta.created_at ASC
                  )
                  FROM chat_thread_attachments cta
                  WHERE cta.message_id = cm.id
                ),
                '[]'::json
              ) AS attachments
       FROM chat_messages cm
       LEFT JOIN profiles p ON cm.user_id = p.id
       WHERE cm.thread_id = $1
       ORDER BY cm.created_at ASC`,
      [threadId]
    );

    // Parse JSONB data if it comes back as string (some drivers do this).
    // A parse failure means corrupted data, not "field absent" — log it so it
    // doesn't masquerade as a message without tool calls.
    const parseJsonField = (data: unknown, fieldName: string, messageId: unknown): unknown => {
      if (typeof data === 'string') {
        try {
          return JSON.parse(data);
        } catch {
          log.warn(
            `Corrupted JSONB in chat_messages.${fieldName} (message ${String(messageId)}): ${data.slice(0, 100)}`
          );
          return null;
        }
      }
      return data;
    };

    // Debug: Log what we got from the database
    for (const msg of messages) {
      if (msg.tool_calls || msg.tool_results) {
        log.info(
          `[Load] Message ${msg.id}: tool_calls=${msg.tool_calls ? 'present' : 'null'}, tool_results=${msg.tool_results ? 'present' : 'null'}`
        );
        if (msg.tool_calls) {
          log.info(
            `[Load] tool_calls type: ${typeof msg.tool_calls}, isArray: ${Array.isArray(msg.tool_calls)}`
          );
        }
      }
    }

    // Build a map of toolCallId -> result for efficient lookup
    const buildResultsMap = (toolResults: unknown, messageId: unknown): Map<string, unknown> => {
      const map = new Map<string, unknown>();
      const parsed = parseJsonField(toolResults, 'tool_results', messageId);
      if (!Array.isArray(parsed)) return map;

      for (const tr of parsed) {
        if (tr && typeof tr === 'object' && 'toolCallId' in tr) {
          const toolResult = tr as { toolCallId: string; result?: unknown };
          map.set(toolResult.toolCallId, toolResult.result ?? toolResult);
        }
      }
      return map;
    };

    // A 'streaming' row is either a turn still running (its stream is live in
    // Redis — the client re-attaches) or one that died before finalize. Only
    // the last row can be running: one Redis lookup, not one per old row.
    const liveStreamIds = new Set<string>();
    const lastRow = messages.at(-1);
    if (lastRow?.status === 'streaming' && lastRow.role === 'assistant') {
      const status = await resumableStreams.status(String(lastRow.id)).catch(() => 'missing');
      if (status === 'streaming') liveStreamIds.add(String(lastRow.id));
    }

    // A sharepic stamped with a canvas that is now in the trash must not send
    // „Im Studio öffnen" there: parsed once here, the stamp is dropped in place.
    for (const msg of messages) {
      msg.tool_results = parseJsonField(msg.tool_results, 'tool_results', msg.id);
    }
    await dropDeadCanvasStamps(
      postgres,
      messages.map((msg) => msg.tool_results)
    );

    const formattedMessages = messages.map((msg) => {
      const parsedToolResults = parseJsonField(msg.tool_results, 'tool_results', msg.id);
      const parsedToolCalls = parseJsonField(msg.tool_calls, 'tool_calls', msg.id);
      const content = (msg.content as string) || '';
      const parsedAttachments = parseJsonField(msg.attachments, 'attachments', msg.id);
      const fileAttachments = Array.isArray(parsedAttachments)
        ? parsedAttachments.flatMap((attachment) => {
            if (!attachment || typeof attachment !== 'object') return [];
            const record = attachment as Record<string, unknown>;
            if (
              typeof record.id !== 'string' ||
              typeof record.name !== 'string' ||
              typeof record.contentType !== 'string' ||
              typeof record.preview !== 'string' ||
              typeof record.truncated !== 'boolean'
            ) {
              return [];
            }
            return [
              {
                id: record.id,
                name: record.name,
                contentType: record.contentType,
                // PDF-Anhänge tragen `## Seite N` für das Modell, nicht für Menschen.
                preview: removePageMarkerLines(record.preview),
                truncated: record.truncated,
                ...(typeof record.size === 'number' && { size: record.size }),
                ...(typeof record.pageCount === 'number' && { pageCount: record.pageCount }),
              },
            ];
          })
        : [];

      // Extract metadata from tool_results if it's an object (not array)
      // tool_results can be either:
      // - Array: MCP tool invocation results [{toolCallId, result}, ...]
      // - Object: Search metadata {intent, searchCount, citations, searchResults, toolCalls?}
      let metadata:
        | {
            intent?: string;
            searchCount?: number;
            traceId?: string;
            citations?: unknown[];
            searchResults?: unknown[];
            searchImages?: unknown[];
            roleName?: string;
            generatedImage?: Record<string, unknown>;
            createdDocument?: Record<string, unknown>;
            computeData?: Record<string, unknown>;
            browserSession?: Record<string, unknown>;
            agentId?: string;
            turnDurationMs?: number;
            answerMode?: NotebookResolvedAnswerMode;
            answerModeReason?: NotebookAnswerModeReason;
            recipesUsed?: RecipeUsed[];
            sourceTier?: NotebookSourceTier;
            followUpSuggestions?: string[];
            briefing?: Record<string, unknown>;
            confirmActions?: PersistedConfirmAction[];
          }
        | undefined;
      let resultsMap = new Map<string, unknown>();
      let sourceAttachments: ReturnType<typeof notebookSourceAttachments> = [];
      // ChatGraph/SearchGraph persist toolCalls inline inside the metadata object
      // (with result already attached per entry). When present, this takes precedence
      // over the legacy tool_calls column + result-map reconstruction path.
      type EmbeddedToolCall = {
        toolCallId?: string;
        toolName?: string;
        args?: Record<string, unknown>;
        result?: unknown;
      };
      let embeddedToolCalls: EmbeddedToolCall[] | null = null;

      if (parsedToolResults && typeof parsedToolResults === 'object') {
        if (Array.isArray(parsedToolResults)) {
          // It's tool invocation results
          resultsMap = buildResultsMap(msg.tool_results, msg.id);
        } else {
          // It's search metadata or user message metadata (e.g. roleName)
          const meta = parsedToolResults as Record<string, unknown>;
          sourceAttachments = [...notebookSourceAttachments(meta), ...mentionChipAttachments(meta)];
          const answerMode = notebookResolvedAnswerModeSchema.safeParse(meta.answerMode);
          const answerModeReason = notebookAnswerModeReasonSchema.safeParse(meta.answerModeReason);
          const sourceTier = notebookSourceTierSchema.safeParse(meta.sourceTier);
          const recipesUsed = recipesUsedSchema.safeParse(meta.recipesUsed);
          // Bestätigungskarten (#6838) — validiert, siehe Allowlist-Eintrag unten.
          const confirmActionsParse = persistedConfirmActionSchema
            .array()
            .safeParse(meta.confirmActions);
          const parsedConfirmActions = confirmActionsParse.success ? confirmActionsParse.data : [];
          metadata = {
            ...(typeof meta.intent === 'string' && { intent: meta.intent }),
            ...(typeof meta.searchCount === 'number' && { searchCount: meta.searchCount }),
            ...(typeof meta.traceId === 'string' && { traceId: meta.traceId }),
            ...(Array.isArray(meta.citations) && { citations: meta.citations }),
            // Notebook answers persist their source list beside the citations
            // (`notebookStreamController`). It carries the collection/document
            // entries the answer drew on — the sources panel and the Word export
            // read it, so a reloaded conversation needs it back.
            ...(Array.isArray(meta.sources) && { sources: meta.sources }),
            ...(Array.isArray(meta.searchResults) && { searchResults: meta.searchResults }),
            ...(typeof meta.roleName === 'string' && { roleName: meta.roleName }),
            ...(meta.generatedImage && typeof meta.generatedImage === 'object'
              ? { generatedImage: meta.generatedImage as Record<string, unknown> }
              : {}),
            ...(meta.createdDocument && typeof meta.createdDocument === 'object'
              ? { createdDocument: meta.createdDocument as Record<string, unknown> }
              : {}),
            ...(meta.computeData && typeof meta.computeData === 'object'
              ? { computeData: meta.computeData as Record<string, unknown> }
              : {}),
            // website_erkunden: steps + screenshots as asset URLs (no base64).
            ...(meta.browserSession && typeof meta.browserSession === 'object'
              ? { browserSession: meta.browserSession as Record<string, unknown> }
              : {}),
            ...(typeof meta.agentId === 'string' && { agentId: meta.agentId }),
            // Stamped by finalizeAssistantMessage — the run-activity row's time.
            ...(typeof meta.turnDurationMs === 'number' && { turnDurationMs: meta.turnDurationMs }),
            // Notebook-Seite: in welchem Antwortmodus die Antwort lief — trägt
            // den Modus-Chip über den Reload.
            ...(answerMode.success && { answerMode: answerMode.data }),
            // Warum der Modus lief — „automatisch gewählt" überlebt so den Reload.
            ...(answerModeReason.success && { answerModeReason: answerModeReason.data }),
            // „Rezept: …" unter der Antwort — Chat wie Notebook-Seite. Fehlte
            // hier bis 11/2026, die Zeile verschwand beim Reload.
            ...(recipesUsed.success &&
              recipesUsed.data.length > 0 && { recipesUsed: recipesUsed.data }),
            // Quellen-Ampel: the note under a notebook answer that ran with the tier on.
            ...(sourceTier.success &&
              sourceTier.data === 'documents-first' && {
                sourceTier: sourceTier.data,
              }),
            // Web-search image hits. Re-signed on every load rather than read
            // back verbatim: the persisted rows carry no `proxyUrl` (a signed
            // handle expires after 24h, the row does not), so the fresh handle
            // is minted here — the same "sign at the moment of handing out"
            // rule the live stream follows. With no signing secret configured
            // `withImageProxy` returns the entry unchanged and the client falls
            // back to plain links.
            ...(Array.isArray(meta.searchImages)
              ? { searchImages: rehydrateSearchImages(meta.searchImages) }
              : {}),
            // Freigabe-Karten für geänderte Konnektor-Werkzeuge: ohne das Feld
            // ist die Karte nach einem Reload weg, und eine schon beantwortete
            // zeigte wieder ihre Knöpfe statt der Plakette.
            ...(Array.isArray(meta.toolGrants) ? { toolGrants: meta.toolGrants as unknown[] } : {}),
            // Offene Werkzeug-Freigaben: ohne sie ist die Karte nach einem
            // Reload weg und der pausierte Zug nicht mehr entscheidbar.
            ...(meta.pendingApproval && typeof meta.pendingApproval === 'object'
              ? { pendingApproval: meta.pendingApproval as Record<string, unknown> }
              : {}),
            // Die früher im Zug entschiedenen Freigaben (#5051): ohne sie zeigt
            // der Reload nur die Pille der letzten Pause.
            ...(Array.isArray(meta.decidedApprovals)
              ? { decidedApprovals: meta.decidedApprovals as unknown[] }
              : {}),
            // Offene Loop-Rückfragen (#3220): dieselbe Begründung — ohne das
            // Feld ist die Frage nach einem Reload weg und nicht beantwortbar.
            ...(meta.pendingClarification && typeof meta.pendingClarification === 'object'
              ? { pendingClarification: meta.pendingClarification as Record<string, unknown> }
              : {}),
            // Tagesbriefing: die Ein-Klick-Aufträge unter der Nachricht und die
            // Briefing-Marke — ohne sie sind die Chips nach dem Laden weg.
            ...(Array.isArray(meta.followUpSuggestions) && {
              followUpSuggestions: meta.followUpSuggestions.filter(
                (x): x is string => typeof x === 'string'
              ),
            }),
            ...(meta.briefing && typeof meta.briefing === 'object'
              ? { briefing: meta.briefing as Record<string, unknown> }
              : {}),
            // Bestätigungskarten (#6838): ohne das Feld sind die Karten nach
            // einem Reload weg. Validiert statt gecastet — die Zeilen können
            // von älteren Builds stammen, und eine kaputte Karte dürfte nie
            // einen Link rendern.
            ...(parsedConfirmActions.length > 0 ? { confirmActions: parsedConfirmActions } : {}),
          };
          if (Array.isArray(meta.toolCalls)) {
            embeddedToolCalls = meta.toolCalls as EmbeddedToolCall[];
          }
        }
      }

      const attachments = [...fileAttachments, ...sourceAttachments];

      // Build tool invocations array. Prefer embedded toolCalls from the metadata
      // object (inline {toolCallId, toolName, args, result}); fall back to the
      // legacy split-column path (tool_calls + tool_results-as-array).
      const toolInvocations = embeddedToolCalls
        ? embeddedToolCalls.map((tc, index) => {
            const callId = tc.toolCallId || `tool-${index}`;
            return {
              toolCallId: callId,
              toolName: tc.toolName || 'unknown',
              args: tc.args || {},
              state: tc.result !== undefined ? 'result' : 'call',
              result: tc.result,
            };
          })
        : Array.isArray(parsedToolCalls)
          ? parsedToolCalls.map((tc: unknown, index: number) => {
              const toolCall = tc as {
                toolCallId?: string;
                toolName?: string;
                args?: Record<string, unknown>;
              };
              const callId = toolCall.toolCallId || `tool-${index}`;
              const result = resultsMap.get(callId);
              return {
                toolCallId: callId,
                toolName: toolCall.toolName || 'unknown',
                args: toolCall.args || {},
                state: result !== undefined ? 'result' : 'call',
                result: result,
              };
            })
          : undefined;

      // Build parts array for AI SDK v4.2+ compatibility
      // This ensures messages work with both legacy content field and new parts array
      const parts: Array<{ type: string; text?: string; toolInvocation?: unknown }> = [];

      // Add tool invocation parts first (they appear before text in the UI)
      if (toolInvocations) {
        for (const toolInvocation of toolInvocations) {
          parts.push({
            type: 'tool-invocation',
            toolInvocation,
          });
        }
      }

      // Add text part if content exists
      if (content) {
        parts.push({
          type: 'text',
          text: content,
        });
      }

      return {
        id: msg.id,
        role: msg.role,
        content,
        createdAt: msg.created_at,
        parts: parts.length > 0 ? parts : undefined,
        toolInvocations,
        ...(attachments.length > 0 ? { attachments } : {}),
        metadata: {
          ...metadata,
          ...(embeddedToolCalls ? { toolCalls: embeddedToolCalls } : {}),
          ...(msg.user_id ? { senderId: msg.user_id, senderName: msg.sender_name || null } : {}),
          // A row still 'streaming' at read time is an aborted turn (the request
          // ended before finalize) — surface it so the frontend can mark the
          // partial reply as interrupted. `live`: the turn is still running and
          // resumable; `interrupted` stays alongside for clients without resume.
          ...(msg.status === 'streaming' ? { interrupted: true } : {}),
          ...(liveStreamIds.has(String(msg.id)) ? { live: true } : {}),
        },
      };
    });

    // Offene Bestätigungskarten ohne Redis-Eintrag als abgelaufen stempeln (#6838).
    await stampExpiredConfirmActions(formattedMessages, threadId);

    res.json(formattedMessages);
  } catch (error) {
    log.error('Error fetching messages:', error);
    res.status(500).json({ error: 'Failed to fetch messages' });
  }
});

router.delete('/', async (req, res) => {
  try {
    const threadId = req.query.threadId as string;
    const user = getUser(req);

    if (!threadId) {
      return res.status(400).json({ error: 'Thread ID is required' });
    }

    if (!user?.id) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const postgres = getPostgresInstance();

    const thread = await postgres.query(
      'SELECT user_id FROM chat_threads WHERE id = $1 AND deleted_at IS NULL LIMIT 1',
      [threadId]
    );
    if ((thread as { user_id: string }[]).length === 0) {
      return res.status(404).json({ error: 'Thread not found' });
    }
    if (!(await isThreadOwner(ThreadId(threadId), UserId(user.id)))) {
      return res.status(403).json({ error: 'Only thread owner can delete messages' });
    }

    await postgres.query(`DELETE FROM chat_messages WHERE thread_id = $1`, [threadId]);

    res.json({ success: true });
  } catch (error) {
    log.error('Error deleting messages:', error);
    res.status(500).json({ error: 'Failed to delete messages' });
  }
});

export default router;
