import { type SourceCoverage } from '@gruenerator/contracts';

import { normalizePersistedConfirmAction } from '../lib/confirmAction';
import {
  decidedApprovalPills,
  TOOL_APPROVAL_OPTIONS,
  type PersistedApprovalPause,
  type ToolApprovalState,
} from '../lib/toolApproval';
import { dropDuplicateToolCalls } from '../lib/toolCallParts';
import { buildToolDerivedCustom } from '../lib/toolDerivedCustom';
import { toolGrantPartFields, type McpToolGrant } from '../lib/toolGrant';
import { INTENT_TO_TOOL } from '../lib/toolMappings';

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };

interface PersistedToolCall {
  toolCallId: string;
  toolName: string;
  args: Record<string, unknown>;
  result?: unknown;
}

export interface LoadedMessage {
  id: string;
  role: string;
  content: string;
  created_at?: string;
  metadata?: {
    intent?: string;
    searchCount?: number;
    traceId?: string;
    citations?: Array<{
      id: number;
      title: string;
      url: string;
      snippet?: string;
      domain?: string;
      coverage?: SourceCoverage;
    }>;
    searchResults?: Array<{ title: string; url: string; snippet?: string }>;
    /**
     * Web-search image hits. `proxyUrl` is minted fresh by the backend on every
     * load (the persisted row holds none — a signed handle expires, the row does
     * not), so a reloaded thread can still show thumbnails rather than links.
     */
    searchImages?: Array<{ title: string; url: string; domain: string; proxyUrl?: string }>;
    generatedImage?: { url: string; prompt?: string; [key: string]: unknown };
    toolCalls?: PersistedToolCall[];
    senderId?: string;
    senderName?: string | null;
    roleName?: string;
    /** Row was still status='streaming' after request end — interrupted turn. */
    interrupted?: boolean;
    /** Wall time of the turn, stamped by `finalizeAssistantMessage`. */
    turnDurationMs?: number;
    /** Folgefragen unter der letzten Antwort (z. B. Tagesbriefing). */
    followUpSuggestions?: string[];
    /** The turn is still running server-side and can be re-attached
     *  (`resumableStream.splitLiveTurn`). Comes with `interrupted` for old clients. */
    live?: boolean;
    /** Eine Loop-Rückfrage (`ask_human`, #3220). Solange `resolved` falsch ist,
     *  kommt die beantwortbare Karte nach einem Reload zurück. Muss mit
     *  `threadMessageConversion.ts` in Schritt bleiben (siehe Kommentar an den
     *  custom-Feldern unten). */
    pendingClarification?: {
      askTurnId: string;
      toolCallId: string;
      question: string;
      options?: string[];
      resolved?: boolean;
      answer?: string;
    };
    /** Freigabe-Karten für geänderte Konnektor-Werkzeuge (`resolved` nach der Antwort). */
    toolGrants?: McpToolGrant[];
    /** Bestätigungskarten samt Stand, aus der Zeile (Form wird geprüft). */
    confirmActions?: unknown[];
    pendingApproval?: PersistedApprovalPause;
    /** Die früher im selben Zug entschiedenen Freigaben (#5051). */
    decidedApprovals?: PersistedApprovalPause[];
  };
}

type ToolCallPart = {
  readonly type: 'tool-call';
  readonly toolCallId: string;
  readonly toolName: string;
  /** JSON-eng gehalten: assistant-ui verlangt ReadonlyJSONObject-kompatible args. */
  readonly args: JsonObject;
  readonly result?: unknown;
  readonly approval?: ToolApprovalState & { readonly options?: typeof TOOL_APPROVAL_OPTIONS };
  readonly title?: string;
  readonly serverName?: string;
};

type TextPart = { type: 'text'; text: string };

export interface ConvertedMessage {
  role: 'user' | 'assistant';
  content: Array<TextPart | ToolCallPart>;
  id: string;
  /** `requires-action` bei offener Rückfrage oder Werkzeug-Freigabe — sonst
   *  verweigert assistant-ui die Antwort auf die rehydrierte Karte.
   *  `fromThreadMessageLike` bevorzugt diesen Status vor dem Auto-Status. */
  status?: { type: 'requires-action'; reason: 'tool-calls' };
  metadata?: { custom: Record<string, unknown> };
}

export function extractContent(content: unknown): string {
  if (typeof content !== 'string') return '';

  if (content.startsWith('[{') && content.includes('"type":"text"')) {
    try {
      const parts: unknown = JSON.parse(content);
      if (Array.isArray(parts)) {
        return parts
          .filter(
            (p: unknown): p is { type: string; text: string } =>
              p !== null && typeof p === 'object' && 'type' in p && p.type === 'text' && 'text' in p
          )
          .map((p) => p.text)
          .join('');
      }
    } catch {
      // Not valid JSON, return as-is
    }
  }

  return content;
}

export function convertToThreadMessageLike(messages: LoadedMessage[]): ConvertedMessage[] {
  return messages
    .filter(
      // Interrupted turn with no delta ever received: nothing to render.
      (m) =>
        !(
          m.role === 'assistant' &&
          m.metadata?.interrupted &&
          !extractContent(m.content) &&
          !m.metadata?.toolCalls?.length &&
          !m.metadata?.pendingApproval?.calls.length
        )
    )
    .map((m) => {
      const textContent = extractContent(m.content);

      const contentParts: Array<TextPart | ToolCallPart> = [];

      // Entschiedene Freigaben: die Pille steht vor der Karte ihres Aufrufs —
      // wie im Web (`threadMessageConversion.ts`).
      const pills = decidedApprovalPills([
        ...(m.metadata?.decidedApprovals ?? []),
        m.metadata?.pendingApproval,
      ]);

      if (m.metadata?.toolCalls) {
        for (const [i, tc] of m.metadata.toolCalls.entries()) {
          const pill = pills.get(tc.toolCallId);
          if (pill) {
            pills.delete(tc.toolCallId);
            contentParts.push(pill);
          }
          if (tc.toolName === 'ask_human') {
            // Beantwortete Loop-Rückfrage: echte args (question/options),
            // Antwort als String — die Karte rendert `String(result)`.
            const answer = (tc.result as Record<string, unknown> | undefined)?.answer;
            contentParts.push({
              type: 'tool-call' as const,
              toolCallId: tc.toolCallId || `tc_${m.id}_${i}`,
              toolName: tc.toolName,
              // Aus der Datenbank gelesenes JSON — die Form ist JSON-tauglich,
              // der persistierte Typ nur weiter gefasst.
              args: (tc.args ?? {}) as JsonObject,
              result: answer != null ? String(answer) : tc.result,
            });
            continue;
          }
          contentParts.push({
            type: 'tool-call' as const,
            toolCallId: tc.toolCallId || `tc_${m.id}_${i}`,
            toolName: tc.toolName,
            args: { query: String((tc.args as Record<string, unknown>)?.query ?? '') },
            result: tc.result,
          });
        }
      } else if (m.role === 'assistant' && m.metadata?.intent && m.metadata.searchResults?.length) {
        const toolName = INTENT_TO_TOOL[m.metadata.intent];
        if (toolName) {
          contentParts.push({
            type: 'tool-call' as const,
            toolCallId: `tc_legacy_${m.id}`,
            toolName,
            args: { query: '' },
            result: { results: m.metadata.searchResults },
          });
        }
      }

      // Ein entschiedener Aufruf ohne eigene Karte (z. B. abgelehnt) behält
      // seine Pille trotzdem. Sie steht VOR einer offenen Rückfrage: die letzte
      // Karte ist die Pause, die der Adapter beantwortet.
      for (const pill of pills.values()) contentParts.push(pill);

      // Offene Loop-Rückfragen überleben den Reload: die ask_human-Karte kommt
      // ohne Ergebnis zurück und bleibt beantwortbar (Redis-Zustand: 24 h).
      const pendingClar = m.metadata?.pendingClarification;
      const clarUnresolved = pendingClar != null && pendingClar.resolved !== true;
      if (clarUnresolved) {
        contentParts.push({
          type: 'tool-call' as const,
          toolCallId: pendingClar.toolCallId,
          toolName: 'ask_human',
          args: {
            question: pendingClar.question,
            ...(pendingClar.options ? { options: pendingClar.options } : {}),
          },
        });
      }

      // Offene Werkzeug-Freigaben überleben den Reload: volle Argumente und
      // Dienstbeschriftung bleiben sichtbar, und assistant-ui erhält wieder
      // sein Approval-Gate statt eines nie endenden Shimmers.
      const pendingApproval = m.metadata?.pendingApproval;
      const approvalVisible = pendingApproval != null && pendingApproval.resolved !== true;
      const approvalUnresolved = approvalVisible && pendingApproval.resolved !== 'expired';
      if (approvalVisible) {
        for (const call of pendingApproval.calls) {
          contentParts.push({
            type: 'tool-call',
            toolCallId: call.toolCallId,
            toolName: call.toolName,
            args: (call.args ?? {}) as JsonObject,
            approval: {
              id: call.toolCallId,
              options: TOOL_APPROVAL_OPTIONS,
              ...(pendingApproval.resolved === 'expired' ? { resolution: 'expired' as const } : {}),
            },
            ...(call.title != null ? { title: call.title } : {}),
            ...(call.serverName != null ? { serverName: call.serverName } : {}),
          });
        }
      }

      for (const grant of m.metadata?.toolGrants ?? []) {
        const fields = toolGrantPartFields(grant);
        contentParts.push({
          type: 'tool-call',
          ...fields,
          args: fields.args as unknown as JsonObject,
        });
      }

      contentParts.push({ type: 'text' as const, text: textContent });

      const custom: Record<string, unknown> = {};
      if (m.metadata?.senderId) {
        custom.senderId = m.metadata.senderId;
        custom.senderName = m.metadata.senderName ?? null;
      }
      if (m.metadata?.roleName) custom.roleName = m.metadata.roleName;
      if (m.metadata?.interrupted) custom.interrupted = true;
      if (m.metadata?.citations) custom.citations = m.metadata.citations;
      // Keep in step with PASSTHROUGH_METADATA_FIELDS in
      // runtime/threadMessageConversion.ts — that is the same contract, written
      // out as a list with a guard test; this converter states it by hand and
      // has drifted from it before. A field the live stream writes onto `custom`
      // but this loop does not rebuild renders once and then vanishes on the
      // next thread switch, silently and only on mobile.
      if (m.metadata?.searchImages) custom.searchImages = m.metadata.searchImages;
      if (m.metadata?.generatedImage) custom.generatedImage = m.metadata.generatedImage;
      if (m.metadata?.turnDurationMs) custom.turnDurationMs = m.metadata.turnDurationMs;
      if (m.metadata?.followUpSuggestions?.length)
        custom.followUpSuggestions = m.metadata.followUpSuggestions;
      Object.assign(custom, buildToolDerivedCustom(m.metadata?.toolCalls));
      const cards = (m.metadata?.confirmActions ?? [])
        .map(normalizePersistedConfirmAction)
        .filter((c): c is NonNullable<typeof c> => c !== null);
      if (cards.length > 0) custom.confirmActions = cards;
      if (m.metadata?.intent || m.metadata?.traceId)
        custom.streamMetadata = {
          intent: m.metadata.intent ?? 'direct',
          searchCount: m.metadata.searchCount ?? 0,
          ...(m.metadata.traceId && { traceId: m.metadata.traceId }),
        };

      return {
        role: m.role as 'user' | 'assistant',
        content: dropDuplicateToolCalls(contentParts),
        id: m.id,
        ...(clarUnresolved || approvalUnresolved
          ? { status: { type: 'requires-action' as const, reason: 'tool-calls' as const } }
          : {}),
        metadata: Object.keys(custom).length > 0 ? { custom } : undefined,
      };
    });
}
