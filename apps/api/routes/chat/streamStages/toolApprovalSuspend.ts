import { randomUUID } from 'node:crypto';

import { createLogger } from '../../../utils/logger.js';
import { withoutPageContent } from '../agents/computerUseClientTool.js';
import { persistedConfirmCards } from '../services/confirmActionService.js';
import { persistSuspendedTurnAttachments } from '../services/postResponseService.js';
import {
  createMessage,
  finalizeAssistantMessage,
  touchThread,
} from '../services/threadPersistenceService.js';
import { toolApprovalStateStore } from '../services/toolApprovalStateStore.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';
import type {
  PendingClientToolRequest,
  PendingToolCall,
  PersistedStep,
} from '../services/agenticLoop/types.js';
import type { StoredRequestContext } from '../services/pipelineStateStore.js';
import type { SSEWriter } from '../services/sseHelpers.js';
import type { StreamHandlerResult } from './types.js';

const log = createLogger('ToolApprovalSuspend');

export interface SuspendForApprovalParams {
  sse: SSEWriter;
  threadId: string;
  classifiedState: ChatGraphState;
  requestContext: StoredRequestContext;
  pendingApproval: PendingToolCall[];
  /** Ein schon freigegebener Browser-Aufruf desselben Steps — läuft nach der Entscheidung (#5044). */
  heldClientTool?: PendingClientToolRequest | null;
  /** Was bis zum Gate gestreamt wurde — bleibt stehen und wird fortgeschrieben. */
  partialText: string;
  priorSteps: PersistedStep[];
  /** Die vor dem Streamen angelegte Platzhalter-Zeile, falls vorhanden. */
  pendingId: string | null;
  startTime: number;
  /** Früher im Zug aufgelöste Pausen — eine schon entschiedene Freigabe
   *  wandert dabei nach `decidedApprovals` (#5051). */
  resolvedPause?: Record<string, unknown>;
}

/**
 * Die neue Pause belegt `pendingApproval`. Eine dort schon entschiedene Freigabe
 * desselben Zuges wandert vorher in die Liste `decidedApprovals` — sonst
 * überschreibt die neue Karte die alte, und nach einem Reload fehlt deren
 * Pille (#5051).
 */
function archiveDecidedApproval(
  resolvedPause: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!resolvedPause?.pendingApproval) return resolvedPause;
  const { pendingApproval, ...rest } = resolvedPause;
  const earlier: unknown[] = Array.isArray(rest.decidedApprovals) ? rest.decidedApprovals : [];
  return { ...rest, decidedApprovals: [...earlier, pendingApproval] };
}

/**
 * Pausiert den Zug an einem freigabepflichtigen Werkzeugaufruf.
 *
 * Reihenfolge ist Vertrag: erst persistieren, dann fragen. Wer zuerst fragt und
 * dann speichert, riskiert eine Karte, deren Fortsetzung nirgends steht.
 *
 * Anders als `suspendTurn` wird der Platzhalter NICHT verworfen: hier wurde
 * eventuell schon Text gestreamt, und die Karte muss einen Reload überleben.
 */
export async function suspendForToolApproval({
  sse,
  threadId,
  classifiedState,
  requestContext,
  pendingApproval,
  heldClientTool,
  partialText,
  priorSteps,
  pendingId,
  startTime,
  resolvedPause,
}: SuspendForApprovalParams): Promise<StreamHandlerResult> {
  const approvalTurnId = randomUUID();
  const carried = archiveDecidedApproval(resolvedPause);

  const stored = await toolApprovalStateStore.store(threadId, {
    approvalTurnId,
    calls: pendingApproval,
    ...(heldClientTool ? { heldClientTool } : {}),
    priorSteps,
    partialText,
    pausedMessageId: pendingId,
    ...(carried ? { resolvedPause: carried } : {}),
    classifiedState,
    requestContext,
  });

  if (!stored) {
    // Ohne gespeicherten Zustand gäbe es nichts fortzusetzen. Dann lieber
    // ehrlich abbrechen als eine Karte zeigen, deren Knöpfe ins Leere führen.
    log.error(`[Freigabe] Zustand nicht speicherbar (Thread ${threadId}) — Zug wird beendet`);
    sse.send('error', {
      error: 'Die Freigabe konnte nicht vorbereitet werden. Bitte stelle die Anfrage noch einmal.',
    });
    sse.send('done', { threadId, citations: [], interrupted: false });
    sse.end();
    return { status: 200 as const, body: undefined };
  }

  // Erst die Anhänge des Turns sichern, dann fragen: der Browser holt die
  // Tabellen-Bytes für Pyodide aus diesen Zeilen (auch nach einem Reload).
  await persistSuspendedTurnAttachments(threadId, requestContext);

  // Schon vorher ausgestellte Bestätigungskarten gehören in die pausierte
  // Zeile, sonst sind sie nach einem Reload weg (#6838).
  const confirmActions = await persistedConfirmCards(threadId, sse.confirmCards);
  const metadata: Record<string, unknown> = {
    intent: classifiedState.intent,
    searchCount: 0,
    citations: [],
    ...carried,
    toolCalls: withoutPageContent(priorSteps),
    ...(confirmActions.length > 0 ? { confirmActions } : {}),
    pendingApproval: {
      approvalTurnId,
      calls: pendingApproval,
      resolved: false,
    },
  };

  try {
    if (pendingId) {
      await finalizeAssistantMessage(pendingId, partialText || null, metadata);
    } else {
      await createMessage(threadId, 'assistant', partialText || null, metadata);
    }
    await touchThread(threadId);
  } catch (err) {
    log.error(`[Freigabe] Nachricht nicht persistierbar (Thread ${threadId}):`, err);
  }

  sse.send('interrupt', {
    interruptType: 'tool_approval',
    threadId,
    approvalTurnId,
    calls: pendingApproval.map((c) => ({
      toolCallId: c.toolCallId,
      toolName: c.toolName,
      args: c.args,
      ...(c.title ? { title: c.title } : {}),
      ...(c.serverName ? { serverName: c.serverName } : {}),
    })),
  });

  sse.send('done', {
    threadId,
    citations: [],
    interrupted: true,
    metadata: {
      intent: classifiedState.intent,
      searchCount: 0,
      totalTimeMs: Date.now() - startTime,
      classificationTimeMs: classifiedState.classificationTimeMs,
      searchTimeMs: 0,
    },
  });
  sse.end();

  log.info(
    `[Freigabe] Zug pausiert (Thread ${threadId}, ${pendingApproval.length} Aufruf(e)): ${pendingApproval
      .map((c) => c.toolName)
      .join(', ')}`
  );
  return { status: 200 as const, body: undefined };
}
