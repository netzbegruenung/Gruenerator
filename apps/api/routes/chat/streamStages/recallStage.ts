/**
 * What the model gets to know about the user's own past work.
 *
 * A best-effort enrichment pass that injects relevant past chats, office
 * documents and reels as context. The Space roster is always surfaced when the
 * thread is filed in one, so the model knows what it could search even when no
 * recall pass ran.
 */

import { createLogger } from '../../../utils/logger.js';
import { withTimeout } from '../../../utils/withTimeout.js';
import { looksLikeToolableQuestion } from '../services/agenticLoop/routing.js';
import { extractTextContent } from '../services/messageHelpers.js';
import {
  formatOfficeDocsBlock,
  formatPastChatsBlock,
  formatReelsBlock,
  getSpaceRecallScope,
  recallOfficeDocuments,
  recallPastChats,
  recallReels,
  rerankRecall,
} from '../services/pastChatRecallService.js';
import { markIfFromPrivateThreads } from '../services/privateTurn.js';
import { sendChatWarning, type SSEWriter } from '../services/sseHelpers.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';
import type { StreamContext } from '../services/streamContext.js';

const log = createLogger('chatGraphContractRouter');

/** Cap best-effort past-chat recall so it never delays the user-facing stream. */
const EXTERNAL_CONTEXT_TIMEOUT_MS = 3_000;

export interface RecallStageParams {
  sse: SSEWriter;
  classifiedState: ChatGraphState;
  actualThreadId: string | undefined;
  userId: string;
  lastUserMessage: StreamContext['lastUserMessage'];
  isNewThread: boolean;
  memoryEnabled: boolean;
}

/**
 * Should a fresh thread get a related past chat put into context unasked?
 *
 * Not on product questions (`hilfe`): their answer lives in the docs, and a
 * recalled past chat carries whatever was answered back then. Measured
 * 27.10.2026: an earlier wrong „wende dich an den Support" for „Wie lösche ich
 * mein Konto?" came back word for word through this pass.
 *
 * Not on a question a tool could answer either (#5138), for the same reason: a
 * recalled „I already checked" is stale by construction. With the recall in
 * context the model answered „Was steht in der Bundestagsdrucksache 21/99999?"
 * and „Was hat der Berliner Senat zur Sanierung der Elsenbrücke geantwortet?"
 * from the earlier chat, with no tool call, even after the recall block told it
 * to look again (#5142). Both classify as plain `agentic`, like a writing order
 * does, so the intent cannot tell them apart; the question shape can. Writing
 * orders („Schreib …", „Mach weiter mit …") keep the recall — that is the
 * continuity it is for. An explicit ask about a past chat is not affected
 * (`explicitRecall`), and the loop can still search past chats itself (`search_threads`).
 */
export function wantsProactiveRecall(intent: string, lastUserText: string): boolean {
  if (intent === 'chat_history' || intent === 'hilfe') return false;
  return !looksLikeToolableQuestion(lastUserText);
}

/** Enriches `classifiedState` in place; never owns the turn. */
export async function runRecallStage({
  sse,
  classifiedState,
  actualThreadId,
  userId,
  lastUserMessage,
  isNewThread,
  memoryEnabled,
}: RecallStageParams): Promise<void> {
  // === Chat history context enrichment ===
  // Explicit: the user referenced a past conversation (classifier/regex).
  // Proactive: first turn of a new thread — surface a relevant past chat so
  // the assistant can continue with continuity, gated on the same
  // memory_enabled toggle as the memory block. The `chat_history` tool handles its own
  // retrieval, so skip the proactive pass for it.
  const explicitRecall =
    classifiedState.searchSources?.includes('chat_history') && !!classifiedState.searchQuery;
  const proactiveRecall =
    isNewThread &&
    memoryEnabled &&
    !!lastUserMessage &&
    wantsProactiveRecall(
      classifiedState.intent,
      extractTextContent(lastUserMessage.content) as string
    );

  // Space scope: when the thread is filed in a Space, recall is restricted to
  // that Space's chats and the model is told which threads it can search.
  const spaceScope = actualThreadId
    ? await getSpaceRecallScope(actualThreadId, userId).catch((err: unknown) => {
        // Was a bare noop — the Space roster silently vanished and recall
        // widened to all chats without anyone noticing.
        log.warn(`[ChatGraph] Space recall scope failed: ${err}`);
        return null;
      })
    : null;

  if (explicitRecall || proactiveRecall) {
    try {
      const recallQuery =
        classifiedState.searchQuery ||
        (lastUserMessage
          ? (extractTextContent(lastUserMessage.content) as string).slice(0, 200)
          : '');
      if (recallQuery.trim()) {
        // Fetch chats + office content + reels, then cross-source rerank to
        // the few most relevant — all inside the best-effort timeout.
        const recalled = await withTimeout(
          (async () => {
            const [chatResults, officeDocs, reels] = await Promise.all([
              recallPastChats(userId, recallQuery, {
                ...(actualThreadId != null && { excludeThreadId: actualThreadId }),
                limit: 3,
                ...(spaceScope && { threadIds: spaceScope.threadIds }),
              }),
              recallOfficeDocuments(userId, recallQuery, 3),
              recallReels(userId, recallQuery, 3),
            ]);
            return rerankRecall(recallQuery, chatResults, officeDocs, 4, reels);
          })(),
          EXTERNAL_CONTEXT_TIMEOUT_MS,
          'past-work recall'
        ).catch(
          () =>
            ({ chats: [], officeDocs: [], reels: [] }) as Awaited<ReturnType<typeof rerankRecall>>
        );
        // Vor der Zuweisung: ohne gespeicherte Markierung gibt es keinen Rückgriff.
        await markIfFromPrivateThreads(
          { state: classifiedState, threadId: actualThreadId ?? null },
          recalled.chats.map((c) => c.threadId)
        );
        const blocks = [
          spaceScope?.rosterBlock ?? '',
          recalled.chats.length > 0 ? formatPastChatsBlock(recalled.chats) : '',
          formatOfficeDocsBlock(recalled.officeDocs),
          formatReelsBlock(recalled.reels),
        ].filter(Boolean);
        if (blocks.length > 0) {
          classifiedState.chatHistoryContext = blocks.join('\n\n');
          log.info(
            `[ChatGraph] Injected recall: ${recalled.chats.length} chats, ${recalled.officeDocs.length} docs, ${recalled.reels.length} reels for "${recallQuery}" (${explicitRecall ? 'explicit' : 'proactive'})`
          );
        }
      }
    } catch (err) {
      // An EXPLICIT recall request ("was haben wir letzte Woche besprochen")
      // that finds nothing because the search broke must not read as "there
      // was nothing". Proactive recall is best-effort and stays quiet.
      log.warn(`[ChatGraph] Past-chat recall failed: ${err}`);
      if (explicitRecall) sendChatWarning(sse, 'recall_degraded');
    }
  }

  // Always surface the Space roster when filed in a Space, even if no recall
  // pass ran (so the model knows it can search the Space's chats on demand).
  if (spaceScope) {
    const existing = classifiedState.chatHistoryContext;
    if (!existing) {
      classifiedState.chatHistoryContext = spaceScope.rosterBlock;
    } else if (!existing.includes(spaceScope.rosterBlock)) {
      classifiedState.chatHistoryContext = `${spaceScope.rosterBlock}\n\n${existing}`;
    }
  }
}
