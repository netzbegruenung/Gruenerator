import { isAiConsentRequiredBody, notebookSourceRefSchema } from '@gruenerator/contracts';
import { getSystemAgent, isFriendAgentId } from '@gruenerator/shared/agents';
import { notifyAiConsentRequired, unauthorizedInfoFromResponse } from '@gruenerator/shared/api';
import { buildMentionToken } from '@gruenerator/shared/utils';

import { hasExplicitMcpScope, parseAllMentions } from '../../lib/mentionParser';
import { notifyWarning } from '../../lib/notify';
import { useChatConfigStore } from '../../stores/chatConfigStore';
import { useAgentStore } from '../../stores/chatStore';
import { useDocumentChatStore } from '../../stores/documentChatStore';
import { useSharepicLiveStore } from '../../stores/sharepicLiveStore';
import { useSocialPostLiveStore } from '../../stores/socialPostLiveStore';
import { getClientToolExecutor } from '../clientTools';
import { getThreadAgentId, isThreadTemporary } from '../GrueneratorThreadListAdapter';
import {
  cancelStream,
  isNetworkDrop,
  abortEndsTurn,
  reattachStream,
  reattachWithBackoff,
} from '../resumableStream';
import {
  ChatStreamError,
  errorStatus,
  streamErrorContext,
  streamErrorMessage,
  STREAM_INTERRUPTED_MESSAGE,
} from '../streamErrorMessage';

import {
  buildRequestBody,
  resolveRuntimeThreadId,
  stripEditorEditTools,
  type ThreadBinding,
  type ExtractedAttachment,
  type FormattedMessage,
  type InjectedCurrentDocument,
} from './buildRequestBody';
import { parseSSEStream } from './parseSSEStream';
import { parseWithReattach } from './reattach';
import { truncateAttachmentContext } from './truncation';

import type { ThreadMode } from '../../stores/chatStore';
import type {
  GrueneratorAdapterConfig,
  GrueneratorAdapterCallbacks,
  StreamOutcome,
  ToolCallPart,
} from './types';
import type {
  ChatModelAdapter,
  ChatModelRunOptions,
  ChatModelRunResult,
  CompleteAttachment,
} from '@assistant-ui/react';
import type {
  CurrentBoard,
  CurrentCanvas,
  CurrentSite,
  NotebookSourceRef,
} from '@gruenerator/contracts';

export type {
  GrueneratorMessageMetadata,
  GrueneratorAdapterConfig,
  GrueneratorAdapterCallbacks,
} from './types';

// Bounded like OpenWebUI's code-interpreter loop: the backend currently issues
// at most one client_tool interrupt per turn, but a misbehaving server must
// never be able to keep the browser executing forever.
const MAX_CLIENT_TOOL_ROUNDS = 3;

/**
 * Report a failure WITHOUT discarding what was already streamed.
 *
 * assistant-ui merges a yielded result as `[...initialContent, ...m.content]`
 * where `initialContent` is frozen at roundtrip start (`[]` for a fresh
 * message) — so any yield carrying `content` REPLACES the whole message. A
 * naive `yield { content: [warning] }` therefore deletes the answer it was
 * meant to annotate. Re-yield the accumulated parts and append the notice.
 */
function appendFailureText(
  lastResult: ChatModelRunResult | undefined,
  text: string,
  status: ReturnType<typeof errorStatus>
): ChatModelRunResult {
  const previous = lastResult?.content ?? [];
  // The status alone renders MessagePrimitive.Error (the red banner with its
  // retry button), so appending the same sentence as a text part showed every
  // failure TWICE — bold in the message and again in the banner. Keep the
  // banner, which is the one with the retry affordance; only append the text
  // when there is a partial answer it needs to annotate.
  if (previous.length === 0) return { ...lastResult, content: previous, status };
  return {
    ...lastResult,
    content: [...previous, { type: 'text' as const, text: `\n\n${text}` }],
    status,
  };
}

/** Partial answer + "the connection dropped" — the answer stays readable. */
function withInterruptionNotice(lastResult: ChatModelRunResult | undefined): ChatModelRunResult {
  return appendFailureText(
    lastResult,
    `⚠️ **${STREAM_INTERRUPTED_MESSAGE}**`,
    errorStatus(
      new ChatStreamError(STREAM_INTERRUPTED_MESSAGE, {
        code: 'stream_interrupted',
        retryable: true,
      })
    )
  );
}

/**
 * Absage im Chat, wenn die Einwilligung fehlt. Der Dialog geht im selben
 * Moment auf (der Auth-Store bekommt das Signal), die Zeile erklärt nur, warum.
 *
 * Zwei Formen, weil es zwei Wege in die Anzeige gibt: der Hauptstream gibt den
 * fertigen Text aus, der Resume-Pfad wirft eine `ChatStreamError` und lässt
 * `streamErrorMessage` die Auszeichnung setzen — wie bei jedem anderen
 * Fehlercode auch.
 */
const AI_CONSENT_REQUIRED_MESSAGE =
  'Für die KI-Funktionen fehlt Deine Einwilligung — bitte bestätige sie im Dialog, dann kannst Du direkt weitermachen.';
const AI_CONSENT_REQUIRED_TEXT = `⚠️ **${AI_CONSENT_REQUIRED_MESSAGE}**`;

/**
 * A 401/403 on the stream or a resume means the session died mid-turn. This is
 * a raw `fetch` path with no axios interceptor, so route it through the app's
 * `onUnauthorized` (probe → redirect on a dead session) — otherwise the user is
 * left in a half-logged-in editor with only an in-thread "Sitzung abgelaufen"
 * message and no way back to login until a manual reload.
 *
 * Eine Ausnahme, und sie ist der Grund für den Rückgabewert: die 403 wegen
 * fehlender Art.-9-Einwilligung ist **kein** Sitzungsproblem. `onUnauthorized`
 * darauf angewandt hieße, die Nutzer*in abzumelden, obwohl ihre Sitzung gilt —
 * nach dem Einwilligen stünde sie vor dem Login statt vor ihrer Frage.
 * Stattdessen bekommt der Auth-Store das Signal, und das Gate erscheint von
 * selbst. `true` = es war dieser Fall.
 */
async function routeUnauthorized(response: Response): Promise<boolean> {
  if (response.status !== 401 && response.status !== 403) return false;
  if (response.status === 403) {
    // clone(): der Aufrufer liest den Rumpf danach teils selbst aus.
    const body: unknown = await response
      .clone()
      .json()
      // Eine 403 ohne JSON-Rumpf (Reverse-Proxy, HTML-Fehlerseite) ist hier
      // keine verschluckte Störung, sondern die Antwort auf die gestellte
      // Frage: „trägt diese Absage den Einwilligungs-Code?" heißt dann nein.
      // Der Aufrufer zeigt sie danach als gewöhnlichen Fehler im Thread.
      // swallow-ok: kein Rumpf = kein Einwilligungs-Code, Fehler bleibt sichtbar
      .catch(() => null);
    if (isAiConsentRequiredBody(body)) {
      notifyAiConsentRequired();
      return true;
    }
  }
  // Ohne den `code` aus dem Rumpf meldet der Abbau, den dies auslösen kann,
  // `auth.401code: unknown` — dieselbe Lücke wie im Chat-apiClient.
  const info = await unauthorizedInfoFromResponse(response);
  void useChatConfigStore.getState().onUnauthorized?.(info);
  return false;
}

/**
 * `history.resume()` for chat threads: re-attach to the turn that was still
 * running when the thread loaded and replay it from its first byte. If it is
 * gone by now (cancelled, expired), show the partial answer the server
 * persisted, marked interrupted — what a reload showed before.
 */
export async function* resumeChatTurn(
  streamId: string,
  partialText: string,
  options: Pick<ChatModelRunOptions, 'abortSignal'>
): AsyncGenerator<ChatModelRunResult, void> {
  const { abortSignal } = options;
  abortSignal?.addEventListener(
    'abort',
    () => {
      if (abortEndsTurn(abortSignal)) cancelStream(streamId);
    },
    { once: true }
  );
  const fallback: ChatModelRunResult = {
    content: partialText ? [{ type: 'text' as const, text: partialText }] : [],
  };
  const response = await reattachStream(streamId, abortSignal).catch(() =>
    reattachWithBackoff(streamId, abortSignal, { used: 0 })
  );
  if (abortSignal?.aborted) return;
  if (!response) {
    yield withInterruptionNotice(fallback);
    return;
  }
  const outcome: StreamOutcome = { interrupted: false, indexedDocumentIds: [], streamId };
  try {
    const final = yield* parseWithReattach(response, {}, outcome, undefined, abortSignal, true);
    if (final.completed === false && !final.interrupted && !final.clientToolInterrupt) {
      yield withInterruptionNotice(final.lastResult ?? fallback);
    }
  } catch {
    if (abortSignal?.aborted) return;
    yield withInterruptionNotice(outcome.lastResult ?? fallback);
  }
}

/**
 * Run-then-answer continuation: while the stream ended in a `client_tool`
 * interrupt, execute the tool locally (clientTools registry) and resume the
 * turn with the result — the backend streams the final answer, which we keep
 * yielding into the SAME assistant message. Returns the outcome of the last
 * stream (with indexedDocumentIds accumulated across rounds).
 */
async function* runClientToolResumes(params: {
  outcome: StreamOutcome;
  fallbackThreadId: string | null;
  callbacks: GrueneratorAdapterCallbacks;
  agentInfo?: { agentId: string; agentMention?: string } | undefined;
  abortSignal?: AbortSignal | undefined;
  /** Modellwahl des Zuges (DE-Modellkosten-Regel: Resume trägt sie mit). */
  modelId?: string | undefined;
  modelSelectionSource?: 'user' | 'auto' | undefined;
}): AsyncGenerator<ChatModelRunResult, StreamOutcome, void> {
  let current = params.outcome;
  let rounds = 0;

  while (current.clientToolInterrupt && rounds < MAX_CLIENT_TOOL_ROUNDS) {
    rounds++;
    const {
      toolName,
      args,
      threadId: interruptThreadId,
      runId,
      clientToolTurnId,
    } = current.clientToolInterrupt;
    const threadId = interruptThreadId ?? params.fallbackThreadId;
    const execute = getClientToolExecutor(toolName);
    if (!execute || !threadId) {
      console.warn(`[ModelAdapter] Cannot resume client tool "${toolName}" — skipping`);
      break;
    }

    let result: unknown;
    // Additiv (12/2026): Computer-Use-Interrupts tragen die toolCallId als
    // eigenes Event-Feld — der lokale Executor (Idempotenz) bekommt sie mit.
    const execArgs =
      current.clientToolInterrupt.toolCallId != null
        ? { ...args, toolCallId: current.clientToolInterrupt.toolCallId }
        : args;
    try {
      result = await execute(execArgs, { threadId });
    } catch (err) {
      result = { error: err instanceof Error ? err.message : String(err) };
    }

    // Phase 3: `needs_user` (Schreibzugriff/fill) — die Host-App bestätigt den
    // konkreten Aufruf, danach wird derselbe Schritt erneut ausgeführt.
    if (
      result != null &&
      typeof result === 'object' &&
      (result as { status?: string }).status === 'needs_user'
    ) {
      const { runId, toolCallId } = current.clientToolInterrupt;
      const { computerUse, confirmComputerUse } = useChatConfigStore.getState();
      if (computerUse?.confirm && confirmComputerUse && runId != null && toolCallId != null) {
        const approved = await confirmComputerUse(runId, toolCallId, args);
        const confirmed = await computerUse.confirm(runId, toolCallId, approved);
        result = approved ? await execute(execArgs, { threadId }) : confirmed;
      }
    }

    // Carry the turn's tool-call parts into the resumed stream (so the
    // run_python card survives), marking the executed tool as completed.
    const priorToolCalls = (current.lastResult?.content ?? [])
      .filter((p): p is ToolCallPart => (p as { type?: string }).type === 'tool-call')
      .map((tc) => (tc.toolName === toolName && tc.result == null ? { ...tc, result } : tc));

    const { fetch: configFetch, endpoints } = useChatConfigStore.getState();
    const resumeResponse = await configFetch(endpoints.chatResume, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        threadId,
        toolName,
        result,
        // Additiv (12/2026), nur Computer-Use: Kennungen zurück an die Pause.
        ...(runId != null && { runId }),
        ...(clientToolTurnId != null && { clientToolTurnId }),
        // DE-Modellkosten-Regel: Resume trägt Modellwahl + Quelle mit, damit eine
        // pausierte Ultra-Nachricht beim Fortsetzen nicht auf Gemma fällt.
        modelId: params.modelId,
        modelSelectionSource: params.modelSelectionSource,
      }),
      signal: params.abortSignal,
    });
    if (!resumeResponse.ok) {
      // Fehlende Einwilligung bekommt denselben Text wie am Hauptstream: der
      // Dialog geht ohnehin auf, und `HTTP error 403` erklärt nichts.
      const consentRequired = await routeUnauthorized(resumeResponse);
      if (consentRequired) throw new ChatStreamError(AI_CONSENT_REQUIRED_MESSAGE);
      const errorData = (await resumeResponse.json().catch(() => ({}))) as { error?: string };
      throw new Error(errorData.error || `HTTP error ${resumeResponse.status}`);
    }

    const nextOutcome: StreamOutcome = { interrupted: false, indexedDocumentIds: [] };
    yield* parseSSEStream(resumeResponse, params.callbacks, nextOutcome, params.agentInfo, {
      toolCalls: priorToolCalls,
    });
    nextOutcome.indexedDocumentIds = [
      ...current.indexedDocumentIds,
      ...nextOutcome.indexedDocumentIds,
    ];
    current = nextOutcome;
  }

  return current;
}

export function createGrueneratorModelAdapter(
  getConfig: () => GrueneratorAdapterConfig,
  callbacks: GrueneratorAdapterCallbacks,
  opts?: { threadBinding?: ThreadBinding }
): ChatModelAdapter {
  const threadBinding: ThreadBinding = opts?.threadBinding ?? 'runtime';
  // Tracks which thread has a pending HITL interrupt — persists across run() calls
  let interruptedThreadId: string | null = null;
  let lastInterruptedResult: ChatModelRunResult | null = null;
  // Der Zug, zu dem die offenen Freigaben gehören. Wird mit der Entscheidung
  // zurückgeschickt, damit das Backend eine späte Antwort auf einen längst
  // abgelösten Zug als solche erkennt statt sie auf den neuen anzuwenden.
  let pendingApprovalTurnId: string | null = null;

  return {
    async *run(options: ChatModelRunOptions): AsyncGenerator<ChatModelRunResult, void> {
      const { messages, abortSignal } = options;
      // Start of the turn — feeds `streamErrorContext` so an unclassified
      // failure reports how far into the stream it died.
      const runStartedAt = Date.now();
      const baseConfig = getConfig();
      // Per-run thread binding: the runtime passes the owning thread's remoteId.
      // Prefer it over the store's currentThreadId, which can lag on rapid
      // thread switches. A draft's first send gets it too: append() awaits
      // initialize() and the runtime then reports the minted remoteId. That is
      // load-bearing — initialize() leaves the store alone when the user has
      // opened another thread meanwhile (#5719), so the store fallback below
      // would name that other thread.
      //
      // BUT assistant-ui also reports its INTERNAL ids as unstable_threadId:
      // the legacy local sentinel "__DEFAULT_ID__" AND — since useLocalRuntime
      // was rebuilt on the remote-thread-list machinery (aui 0.14.2x) —
      // initialized local threads as "__LOCALID_<id>". Neither is a real server
      // thread — letting one override would make the backend drop the non-UUID
      // (a NEW thread per message, chat lost on reload) and
      // contextProviders.get(threadId) miss, so currentDocument never reaches
      // the backend and the editor never edits. Pinned surfaces (editor
      // sidebars) skip the runtime id entirely; 'runtime' surfaces filter the
      // "__"-prefixed internals (see resolveRuntimeThreadId).
      const runtimeThreadId = resolveRuntimeThreadId(threadBinding, options.unstable_threadId);
      if (!runtimeThreadId && options.unstable_threadId && !baseConfig.threadId) {
        console.warn(
          '[ChatAdapter] no usable thread id (runtime id ignored, no surface threadId) — request will create a new thread',
          options.unstable_threadId
        );
      }
      const config = runtimeThreadId ? { ...baseConfig, threadId: runtimeThreadId } : baseConfig;

      // unstable_getMessage() provides the current assistant message (not in messages array).
      // This is where addResult() writes the user's answer for human tool calls.
      const currentAssistant = options.unstable_getMessage?.();

      // Resume detection via unstable_getMessage() — the canonical way to read addResult() answers.
      // assistant-ui writes the result onto the current assistant message, NOT into messages[].
      if (currentAssistant) {
        // assistant-ui HÄNGT den Inhalt einer Fortsetzung an die pausierte
        // Nachricht an (`performRoundtrip`: `[...initialContent, ...content]`),
        // statt ihn zu ersetzen. Eine Karte, die dort schon steht, darf die
        // Fortsetzung deshalb nicht noch einmal liefern — zwei Parts mit
        // derselben toolCallId reißen die ganze Nachricht mit
        // „Duplicate key toolCallId-…" ab (GlitchTip #660).
        const knownToolCallIds = new Set(
          (currentAssistant.content ?? []).flatMap((p) =>
            p.type === 'tool-call' ? [p.toolCallId] : []
          )
        );

        // Werkzeug-Freigabe VOR ask_human: assistant-ui ruft `run()` erst
        // wieder auf, wenn ALLE Freigaben entschieden sind, und schreibt bei
        // einer Ablehnung selbst ein `result: { error }` an den Part — das darf
        // nicht als „schon beantwortet" durchgehen.
        const approvalParts = (currentAssistant.content ?? []).filter(
          (p): p is Extract<typeof p, { type: 'tool-call' }> =>
            p.type === 'tool-call' && 'approval' in p && p.approval != null
        );
        const undecided = approvalParts.some(
          (p) => p.approval?.approved === undefined && p.approval?.resolution === undefined
        );
        const decided = approvalParts.filter((p) => p.approval?.approved !== undefined);
        if (decided.length > 0 && !undecided) {
          interruptedThreadId = null;
          const approvalTurnId = pendingApprovalTurnId;
          pendingApprovalTurnId = null;
          const { fetch: configFetch, endpoints } = useChatConfigStore.getState();
          const resumeResponse = await configFetch(endpoints.chatResume, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              threadId: config.threadId,
              // Nach einem Reload ist der Zug hier nicht bekannt — dann bleibt
              // das Feld weg und das Backend prüft wie bisher nur die IDs.
              ...(approvalTurnId != null && { approvalTurnId }),
              toolApprovals: decided.map((p) => ({
                toolCallId: p.toolCallId,
                approved: p.approval?.approved === true,
                ...(p.approval?.optionId != null && { optionId: p.approval.optionId }),
                ...(p.approval?.reason != null && { reason: p.approval.reason }),
              })),
            }),
            signal: abortSignal,
          });

          if (!resumeResponse.ok) {
            const consentRequired = await routeUnauthorized(resumeResponse);
            if (consentRequired) throw new ChatStreamError(AI_CONSENT_REQUIRED_MESSAGE);
            const errorData = (await resumeResponse.json().catch(() => ({}))) as { error?: string };
            throw new Error(errorData.error || `HTTP error ${resumeResponse.status}`);
          }

          let resumeOutcome: StreamOutcome = { interrupted: false, indexedDocumentIds: [] };
          yield* parseSSEStream(
            resumeResponse,
            callbacks,
            resumeOutcome,
            config.agentId ? { agentId: config.agentId } : undefined,
            {
              knownToolCallIds,
              approvedCallIds: new Set(
                decided.filter((p) => p.approval?.approved === true).map((p) => p.toolCallId)
              ),
            }
          );
          // Ein freigegebenes Werkzeug kann im Browser weiterlaufen
          // (`tabelle_auswerten` → `run_python`): ausführen und fortsetzen wie
          // nach dem Hauptstrom, sonst bleibt der Zug am Interrupt stehen.
          if (resumeOutcome.clientToolInterrupt) {
            resumeOutcome = yield* runClientToolResumes({
              outcome: resumeOutcome,
              fallbackThreadId: config.threadId,
              callbacks,
              agentInfo: config.agentId ? { agentId: config.agentId } : undefined,
              abortSignal,
              modelId: config.modelId,
              modelSelectionSource: config.modelSelectionSource,
            });
          }
          if (resumeOutcome.interrupted) {
            interruptedThreadId = config.threadId;
          }
          // Die Fortsetzung ist selbst wieder auf ein Gate gelaufen.
          pendingApprovalTurnId = resumeOutcome.toolApprovalPending?.approvalTurnId ?? null;
          return;
        }
        if (undecided) {
          console.warn('[ModelAdapter] BLOCKED — Werkzeug-Freigabe steht noch aus');
          throw new DOMException('Aborted', 'AbortError');
        }

        const askHumanResult = currentAssistant.content?.find(
          (p) =>
            p.type === 'tool-call' &&
            p.toolName === 'ask_human' &&
            'result' in p &&
            typeof p.result === 'string' &&
            (p.result as string).length > 0
        );
        if (askHumanResult && askHumanResult.type === 'tool-call') {
          const answer = String(askHumanResult.result);
          interruptedThreadId = null;
          lastInterruptedResult = null;
          const { fetch: configFetch, endpoints } = useChatConfigStore.getState();
          const resumeResponse = await configFetch(endpoints.chatResume, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              threadId: config.threadId,
              resume: answer,
              // DE-Modellkosten-Regel: Modellwahl + Quelle mitsenden (siehe oben).
              modelId: config.modelId,
              modelSelectionSource: config.modelSelectionSource,
            }),
            signal: abortSignal,
          });

          if (!resumeResponse.ok) {
            const consentRequired = await routeUnauthorized(resumeResponse);
            if (consentRequired) throw new ChatStreamError(AI_CONSENT_REQUIRED_MESSAGE);
            const errorData = (await resumeResponse.json().catch(() => ({}))) as { error?: string };
            throw new Error(errorData.error || `HTTP error ${resumeResponse.status}`);
          }

          let resumeOutcome: StreamOutcome = { interrupted: false, indexedDocumentIds: [] };
          yield* parseSSEStream(
            resumeResponse,
            callbacks,
            resumeOutcome,
            config.agentId ? { agentId: config.agentId } : undefined,
            { knownToolCallIds }
          );
          if (resumeOutcome.clientToolInterrupt) {
            resumeOutcome = yield* runClientToolResumes({
              outcome: resumeOutcome,
              fallbackThreadId: config.threadId,
              callbacks,
              agentInfo: config.agentId ? { agentId: config.agentId } : undefined,
              abortSignal,
              modelId: config.modelId,
              modelSelectionSource: config.modelSelectionSource,
            });
          }
          if (resumeOutcome.interrupted) {
            interruptedThreadId = config.threadId;
            lastInterruptedResult = resumeOutcome.lastResult ?? null;
            callbacks.onInterrupt?.();
          }
          return;
        }

        // Current assistant has pending ask_human without result — spurious re-invocation.
        const pendingAskHuman = currentAssistant.content?.find(
          (p) =>
            p.type === 'tool-call' && p.toolName === 'ask_human' && !('result' in p && p.result)
        );
        if (pendingAskHuman) {
          console.warn('[ModelAdapter] BLOCKED — pending ask_human without answer');
          throw new DOMException('Aborted', 'AbortError');
        }
      }

      // Stateful guard: block re-invocation if we know this thread has a pending interrupt
      // (covers case where unstable_getMessage returns undefined after history rehydration)
      if (interruptedThreadId && interruptedThreadId === config.threadId) {
        console.warn('[ModelAdapter] BLOCKED — thread has pending interrupt');
        throw new DOMException('Aborted', 'AbortError');
      }

      // Clear stale interrupt if switching to a different thread
      if (interruptedThreadId && interruptedThreadId !== config.threadId) {
        interruptedThreadId = null;
        lastInterruptedResult = null;
      }

      const formattedMessages: FormattedMessage[] = messages.map((m) => {
        const parts: Array<
          | { type: 'text'; text: string }
          | { type: 'image'; image: string }
          | { type: 'file'; name: string; mimeType: string; data: string }
        > = [];

        for (const part of m.content) {
          if (part.type === 'text') {
            parts.push({ type: 'text', text: part.text });
          } else if (part.type === 'image') {
            parts.push({ type: 'image', image: part.image });
          } else if (part.type === 'file') {
            parts.push({
              type: 'file',
              name: (part as { name?: string }).name ?? 'file',
              mimeType: (part as { mimeType?: string }).mimeType ?? 'application/octet-stream',
              data: (part as { data?: string }).data ?? '',
            });
          }
        }

        // Merge attachment content parts into formattedMessages so the backend
        // can also see them when inspecting the messages array directly.
        if (m.role === 'user' && 'attachments' in m) {
          const attachments = (m as { attachments: readonly CompleteAttachment[] }).attachments;
          for (const att of attachments) {
            for (const part of att.content) {
              if (part.type === 'text') {
                parts.push({ type: 'text', text: part.text });
              } else if (part.type === 'image') {
                parts.push({ type: 'image', image: part.image });
              } else if (part.type === 'file') {
                parts.push({
                  type: 'file',
                  name: att.name ?? 'file',
                  mimeType: (part as { mimeType?: string }).mimeType ?? 'application/octet-stream',
                  data: (part as { data?: string }).data ?? '',
                });
              }
            }
          }
        }

        if (parts.length === 0) {
          parts.push({ type: 'text', text: '' });
        }

        return {
          id: m.id,
          role: m.role,
          parts,
        };
      });

      // Resolve effective mode: an agent with routeTo='search' forces 'search' mode
      // regardless of the store's threadMode (the agent IS the mode). Legacy
      // threadMode='search' without a search-agent collapses to 'chat' — the old
      // Suche toggle was removed, so the only path to SearchGraph is the agent.
      const activeAgentForRouting = config.agentId ? getSystemAgent(config.agentId) : null;
      const storedMode = config.threadMode || 'chat';
      const effectiveMode: ThreadMode =
        activeAgentForRouting?.routeTo === 'search'
          ? 'search'
          : storedMode === 'search'
            ? 'chat'
            : storedMode;

      // A search-route agent can't run the surface's edit hooks — see stripEditorEditTools.
      const safeCustomEnabledTools =
        activeAgentForRouting?.routeTo === 'search' && config.customEnabledTools
          ? stripEditorEditTools(config.customEnabledTools)
          : config.customEnabledTools;

      // Skip attachment extraction and mention parsing for non-chat modes
      const isChatMode = effectiveMode === 'chat' || effectiveMode === 'eigener';

      // Extract attachments from AUI's CompleteAttachment objects on the last user message.
      // AUI stores file/image content in message.attachments[].content, NOT in message.content.
      const extractedAttachments: ExtractedAttachment[] = [];

      const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
      if (isChatMode && lastUserMsg && 'attachments' in lastUserMsg) {
        for (const attachment of lastUserMsg.attachments as unknown as Array<{
          name?: string;
          contentType?: string;
          content: Array<
            | { type: 'file'; data: string; mimeType: string }
            | { type: 'image'; image: string }
            | { type: string }
          >;
        }>) {
          for (const part of attachment.content) {
            if (part.type === 'file' && 'data' in part) {
              extractedAttachments.push({
                name: attachment.name || 'file',
                type: (part as { mimeType: string }).mimeType,
                size: Math.ceil(((part as { data: string }).data.length * 3) / 4),
                data: (part as { data: string }).data,
                isImage: false,
              });
            } else if (part.type === 'image' && 'image' in part) {
              const imageData = (part as { image: string }).image;
              const commaIdx = imageData.indexOf(',');
              const header = commaIdx > 0 ? imageData.slice(0, commaIdx) : '';
              const base64Data = commaIdx > 0 ? imageData.slice(commaIdx + 1) : imageData;
              const mimeMatch = header.match(/data:(.*?);/);
              extractedAttachments.push({
                name: attachment.name || 'image',
                type: mimeMatch?.[1] || 'image/jpeg',
                size: Math.ceil((base64Data.length * 3) / 4),
                data: base64Data,
                isImage: true,
              });
            }
          }
        }
      }

      // Extract @-mentions from the last user message for agent routing + notebook/document scoping
      // Only applies in chat mode — search and notebook modes don't use mentions
      let effectiveAgentId = config.agentId;
      let effectiveAgentMention: string | undefined;
      let typedSkillMention: string | null = null;
      let notebookIds: string[] = [];
      let forcedTools: string[] = [];
      let documentIds: string[] = [];
      let textIds: string[] = [];
      let boardIds: string[] = [];
      let sheetIds: string[] = [];
      let docMentionIds: string[] = [];
      let wolkeFiles: ReturnType<typeof parseAllMentions>['wolkeFiles'] = [];
      let connectFiles: ReturnType<typeof parseAllMentions>['connectFiles'] = [];
      const webpageUrls: string[] = [];
      const notebookSourceRefs: NotebookSourceRef[] = [];
      let hasDocumentChat = false;
      if (isChatMode)
        for (let i = formattedMessages.length - 1; i >= 0; i--) {
          const msg = formattedMessages[i];
          if (msg.role !== 'user') continue;
          const textPart = msg.parts.find(
            (p): p is { type: 'text'; text: string } => p.type === 'text'
          );
          if (textPart) {
            const parsed = parseAllMentions(textPart.text);
            // Only override the URL/store-derived agent when the user actually
            // typed an @agent or /skill mention. parseAllMentions falls back to
            // getDefaultAgent() (universal) when no mention exists, which would
            // otherwise silently wipe ?agent=… deep links.
            if (parsed.agentMention !== undefined) {
              effectiveAgentId = parsed.agentId;
              effectiveAgentMention = parsed.agentMention;
            }
            // A typed skill mention beats the store's ambient activeSkillMention
            // (which may still carry an earlier turn's choice) — see
            // buildRequestBody. Popover selects set the store AND produce the
            // same mention here via the pill prefix, so the two paths agree.
            typedSkillMention = parsed.skillMention;
            notebookIds = parsed.notebookIds;
            forcedTools = parsed.forcedTools;
            documentIds = parsed.documentIds;
            textIds = parsed.textIds;
            boardIds = parsed.boardIds;
            sheetIds = parsed.sheetIds;
            docMentionIds = parsed.docMentionIds;
            wolkeFiles = parsed.wolkeFiles;
            connectFiles = parsed.connectFiles;
            hasDocumentChat = parsed.hasDocumentChat;
            // Durable mention tokens instead of stripping: the sent/persisted
            // message keeps @[Label](type:id), so history, retries and the
            // backend can re-derive the mention. Legacy fields above are still
            // sent for compat (old backend / old mobile apps).
            textPart.text = parsed.tokenText;

            // Sticky connector: while a connector is pinned, hold its
            // MCP scope on EVERY message by injecting the durable token + the
            // matching forcedTool. Skip when the user already scoped to any mcp:
            // server this turn (typed @connector) — their explicit choice wins
            // and re-injecting would double the scope.
            const pinned = config.pinnedConnector;
            if (pinned && !hasExplicitMcpScope(forcedTools, textPart.text)) {
              textPart.text =
                `${textPart.text} ${buildMentionToken(pinned.label, 'mcp', pinned.id)}`.trim();
              forcedTools = [...forcedTools, `mcp:${pinned.id}`];
            }

            if (parsed.unresolvedMentions.length > 0) {
              const names = parsed.unresolvedMentions.map((m) => `@${m}`).join(', ');
              console.warn(
                `[ModelAdapter] Unresolved mentions: ${names} — use @docs to browse collaborative documents`
              );
              if (typeof window !== 'undefined') {
                window.dispatchEvent(
                  new CustomEvent('gruenerator:unresolved-mentions', {
                    detail: { mentions: parsed.unresolvedMentions },
                  })
                );
              }
            }
          }
          break;
        }

      // Extract doc/document mentions from the user message's attachments
      // (the "tag" UX). Each picked doc was attached as an assistant-ui
      // CompleteAttachment with a `data` content part carrying our metadata.
      if (isChatMode && lastUserMsg && 'attachments' in lastUserMsg) {
        const seenDocs = new Set(documentIds);
        const seenTexts = new Set(textIds);
        const seenCollab = new Set(docMentionIds);
        const seenWolke = new Set(wolkeFiles.map((f) => `${f.shareLinkId}:${f.path}`));
        const seenConnect = new Set(connectFiles.map((f) => `${f.provider}:${f.fileId}`));
        const seenWeb = new Set(webpageUrls);
        type GruenMentionData =
          | { kind: 'collab'; id: string; slug: string; title: string }
          | {
              kind: 'document';
              documentId: string;
              sourceType: 'notebook' | 'document' | 'text';
            }
          | { kind: 'wolke'; shareLinkId: string; path: string; name: string }
          | { kind: 'connect'; provider: string; fileId: string; name: string; mimeType?: string }
          | { kind: 'webpage'; url: string; name: string }
          | { kind: 'notebook-source'; ref: unknown; title: string };
        const attachments = (lastUserMsg as { attachments: readonly CompleteAttachment[] })
          .attachments;
        for (const att of attachments) {
          if (!att.contentType?.startsWith('application/x-gruenerator-')) continue;
          for (const part of att.content) {
            if (part.type !== 'data') continue;
            const dataPart = part as { type: 'data'; name?: string; data: GruenMentionData };
            if (dataPart.name !== 'gruenerator-mention') continue;
            const data = dataPart.data;
            if (data.kind === 'collab') {
              if (!seenCollab.has(data.id)) {
                seenCollab.add(data.id);
                docMentionIds.push(data.id);
              }
            } else if (data.kind === 'document') {
              if (data.sourceType === 'text') {
                if (!seenTexts.has(data.documentId)) {
                  seenTexts.add(data.documentId);
                  textIds.push(data.documentId);
                }
              } else {
                if (!seenDocs.has(data.documentId)) {
                  seenDocs.add(data.documentId);
                  documentIds.push(data.documentId);
                }
              }
            } else if (data.kind === 'wolke') {
              const key = `${data.shareLinkId}:${data.path}`;
              if (!seenWolke.has(key)) {
                seenWolke.add(key);
                wolkeFiles.push({
                  shareLinkId: data.shareLinkId,
                  path: data.path,
                  name: data.name,
                });
              }
            } else if (data.kind === 'connect') {
              const key = `${data.provider}:${data.fileId}`;
              if (!seenConnect.has(key)) {
                seenConnect.add(key);
                connectFiles.push({
                  provider: data.provider,
                  fileId: data.fileId,
                  name: data.name,
                  ...(data.mimeType ? { mimeType: data.mimeType } : {}),
                });
              }
            } else if (data.kind === 'webpage') {
              if (!seenWeb.has(data.url)) {
                seenWeb.add(data.url);
                webpageUrls.push(data.url);
              }
            } else if (data.kind === 'notebook-source') {
              // Parsed here because one malformed ref would fail the whole
              // request body against the contract, not just this chip.
              const ref = notebookSourceRefSchema.safeParse(data.ref);
              if (ref.success) notebookSourceRefs.push(ref.data);
            }
          }
        }
      }

      // Read thread-persisted documentChatIds for follow-up messages
      const dcStore = useDocumentChatStore.getState();
      const documentChatIds = dcStore.getForThread(config.threadId);

      const { fetch: configFetch, endpoints, contextProviders } = useChatConfigStore.getState();

      // Surface-injected context (e.g. docs editor markdown + selected text).
      // Keyed by threadId, so global chat threads and the docs thread coexist.
      let injectedDocIds: string[] = [];
      let injectedAttachmentContext: string | undefined;
      let injectedCurrentDocument: InjectedCurrentDocument | undefined;
      let injectedCurrentBoard: CurrentBoard | undefined;
      let injectedCurrentCanvas: CurrentCanvas | undefined;
      let injectedCurrentSite: CurrentSite | undefined;
      let injectedSiteCreate = false;
      if (config.threadId) {
        const provider = contextProviders.get(config.threadId);
        if (provider) {
          try {
            const ctx = await provider();
            if (ctx.documentChatIds?.length) injectedDocIds = ctx.documentChatIds;
            if (ctx.currentDocument) {
              const cd = ctx.currentDocument;
              injectedCurrentDocument = {
                id: cd.id,
                title: cd.title ?? null,
                markdown: truncateAttachmentContext(cd.markdown, 80_000) ?? cd.markdown,
                selectionText: cd.selectionText ?? null,
              };
            }
            // Live board context (boards-editor surface). Required for the
            // classifier to route to edit_current_board so the loop's
            // edit_document tool has a board to plan ops against — without it
            // the assistant only chats.
            if (ctx.currentBoard) injectedCurrentBoard = ctx.currentBoard;
            if (ctx.currentSite) injectedCurrentSite = ctx.currentSite;
            if (ctx.siteCreate) injectedSiteCreate = true;
            // Live sharepic context (studio sidebar). Required for the loop's
            // edit_document tool to have a canvas to plan ops against, and the
            // only carrier of the sharepic text the model reads. `text` gets the
            // same 80k cap as currentDocument.markdown — it replaced it.
            if (ctx.currentCanvas) {
              const cc = ctx.currentCanvas;
              injectedCurrentCanvas = {
                ...cc,
                text: truncateAttachmentContext(cc.text, 80_000) ?? cc.text,
              };
            }
            const parts: string[] = [];
            if (ctx.selectionText) parts.push(`## Auswahl:\n${ctx.selectionText}`);
            if (ctx.attachmentContext) parts.push(ctx.attachmentContext);
            const merged = parts.join('\n\n');
            // Cap at 80k chars to keep request bodies bounded.
            injectedAttachmentContext = merged
              ? truncateAttachmentContext(merged, 80_000)
              : undefined;
          } catch (err) {
            console.warn(
              '[ChatAdapter] contextProvider threw, continuing without injected context',
              err
            );
            notifyWarning(
              'Dokumentkontext konnte nicht gelesen werden',
              'Die Antwort bezieht sich möglicherweise nicht auf das Dokument.'
            );
          }
        }
      }

      const mergedDocChatIds = injectedDocIds.length
        ? Array.from(new Set([...documentChatIds, ...injectedDocIds]))
        : documentChatIds;

      // Workplace flow seeds an Antrag/PM/Social text in agent store; pass it
      // along on the FIRST request (no threadId yet) so the backend persists
      // it as the seed assistant message of the brand-new thread.
      const seededInitialAssistantMessage = !config.threadId
        ? useAgentStore.getState().pendingInitialAssistantMessage || undefined
        : undefined;

      // Mode-aware endpoint selection (uses effectiveMode so search-routed agents
      // dispatch to SearchGraph regardless of the store's threadMode).
      const endpoint =
        effectiveMode === 'search'
          ? endpoints.searchStream
          : effectiveMode === 'notebook'
            ? endpoints.notebookStream
            : endpoints.chatStream;

      // Consume the one-shot regenerate / edit-resubmit signal set by the message
      // action UI. Scoped to this thread; a no-op for a normal send.
      const runSignals = useChatConfigStore
        .getState()
        .consumeRunSignals(config.threadId ?? undefined);

      const requestBody = buildRequestBody({
        effectiveMode,
        formattedMessages,
        config,
        effectiveAgentId,
        typedSkillMention,
        safeCustomEnabledTools,
        extractedAttachments,
        notebookIds,
        forcedTools,
        documentIds,
        textIds,
        boardIds,
        sheetIds,
        docMentionIds,
        wolkeFiles,
        connectFiles,
        webpageUrls,
        notebookSourceRefs,
        regenerate: runSignals.regenerate,
        replaceFromMessageId: runSignals.replaceFromMessageId,
        mergedDocChatIds,
        hasDocumentChat,
        injectedCurrentDocument,
        injectedCurrentBoard,
        injectedCurrentCanvas,
        injectedCurrentSite,
        injectedSiteCreate,
        injectedAttachmentContext,
        seededInitialAssistantMessage,
        // Every turn of a temporary thread says so: the server only reads it
        // when it mints the thread — first send, or re-creating a reaped one.
        temporary: config.threadId
          ? isThreadTemporary(config.threadId)
          : useAgentStore.getState().temporaryDraft,
        currentSharepic: (() => {
          const active = useSharepicLiveStore.getState().activeVariant;
          if (!active) return null;
          const { variantId, canvasId, canvasType } = active;
          const region = useSharepicLiveStore.getState().markedRegion;
          return { variantId, canvasId, canvasType, ...(region ? { region } : {}) };
        })(),
        currentSocialPost: (() => {
          const active = useSocialPostLiveStore.getState().activePost;
          return active ? { postId: active.postId } : null;
        })(),
      });

      // A friend's thread always answers as its friend, whatever agent the client
      // has selected (the server pins it). The waiting icon depends on that, and
      // the first server event can take seconds, so name the friend right away.
      const threadAgentId = config.threadId ? getThreadAgentId(config.threadId) : null;
      const friendAgentId = isFriendAgentId(threadAgentId) ? threadAgentId : null;
      if (friendAgentId) {
        yield { metadata: { custom: { agentId: friendAgentId } } };
      }

      let response: Response;
      try {
        response = await configFetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
          signal: abortSignal,
        });
      } catch (fetchError) {
        if (abortSignal?.aborted) return;
        yield { content: [{ type: 'text' as const, text: streamErrorMessage(fetchError) }] };
        return;
      }

      if (!response.ok) {
        const consentRequired = await routeUnauthorized(response);
        yield {
          content: [
            {
              type: 'text' as const,
              text: consentRequired ? AI_CONSENT_REQUIRED_TEXT : streamErrorMessage(null, response),
            },
          ],
        };
        return;
      }

      // The mark rode this request; the next turn starts without it.
      useSharepicLiveStore.getState().setMarkedRegion(null);

      let streamOutcome: StreamOutcome = { interrupted: false, indexedDocumentIds: [] };
      // Stop stops the turn on the server too; leaving the thread (detach)
      // lets it run on, so it can be re-attached later.
      abortSignal?.addEventListener(
        'abort',
        () => {
          if (streamOutcome.streamId && abortEndsTurn(abortSignal)) {
            cancelStream(streamOutcome.streamId);
          }
        },
        { once: true }
      );
      const resolvedAgentId = friendAgentId || effectiveAgentId || config.agentId;
      const streamAgentInfo = resolvedAgentId
        ? { agentId: resolvedAgentId, agentMention: effectiveAgentMention }
        : undefined;
      try {
        streamOutcome = yield* parseWithReattach(
          response,
          callbacks,
          streamOutcome,
          streamAgentInfo,
          abortSignal
        );

        // Run-then-answer: the backend paused this turn so the client executes
        // a tool (e.g. run_python via Pyodide); resume with the result and keep
        // streaming the final answer into the same message.
        if (streamOutcome.clientToolInterrupt) {
          streamOutcome = yield* runClientToolResumes({
            outcome: streamOutcome,
            fallbackThreadId: config.threadId,
            callbacks,
            agentInfo: streamAgentInfo,
            abortSignal,
            modelId: config.modelId,
            modelSelectionSource: config.modelSelectionSource,
          });
        }
      } catch (err) {
        if (abortSignal?.aborted) return;
        // Mid-stream connection drop (proxy timeout, mobile blip, worker
        // recycle) surfaces as TypeError, and parseWithReattach could not
        // re-attach. It used to `return` silently, which left a half-written
        // answer looking finished — the user could not tell a truncated reply
        // from a short one. Mark the turn failed instead: the partial content
        // stays, the banner explains it, and the retry button is right there.
        if (isNetworkDrop(err)) {
          console.warn(
            '[GrueneratorModelAdapter] Stream dropped mid-flight:',
            streamErrorContext(runStartedAt)
          );
          yield withInterruptionNotice(streamOutcome.lastResult);
          return;
        }
        // Other mid-stream errors (e.g. backend SSE `error` event) — surface
        // as an assistant message so the user sees what went wrong in-thread,
        // not just in the dev console. The status additionally gives the
        // message a retry affordance.
        yield appendFailureText(
          streamOutcome.lastResult,
          streamErrorMessage(err),
          errorStatus(err)
        );
        return;
      }

      // A stream that ended without the backend's terminal event is a failure,
      // not a short answer: `done`/`completion` never arrived, so whatever was
      // rendered is incomplete. Interrupts are legitimate non-terminal endings.
      if (
        streamOutcome.completed === false &&
        !streamOutcome.interrupted &&
        !streamOutcome.clientToolInterrupt
      ) {
        console.warn(
          '[GrueneratorModelAdapter] Stream closed without terminal event:',
          streamErrorContext(runStartedAt)
        );
        yield withInterruptionNotice(streamOutcome.lastResult);
        return;
      }

      // Persist server-indexed document IDs to thread for follow-up messages
      if (streamOutcome.indexedDocumentIds.length > 0 && config.threadId) {
        for (const docId of streamOutcome.indexedDocumentIds) {
          dcStore.addToThread(config.threadId, docId);
        }
      }

      if (streamOutcome.interrupted) {
        interruptedThreadId = config.threadId;
        lastInterruptedResult = streamOutcome.lastResult ?? null;
        // Still inside run(): the queue only advances a microtask after the
        // runtime sees this generator finish, so a listener that empties it
        // here is always ahead of the turn that would be stranded.
        callbacks.onInterrupt?.();
      }
      pendingApprovalTurnId = streamOutcome.toolApprovalPending?.approvalTurnId ?? null;
    },
  };
}
