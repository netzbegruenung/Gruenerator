/**
 * Der Chat, den eine wiederkehrende Aufgabe fortsetzt (#6913, Schalter
 * `recurring_tasks.continue_thread`).
 *
 * Der erste Lauf legt den Chat an und merkt ihn in `thread_id`; jeder weitere
 * liest das Gespräch seither und hängt sein Ergebnis an. Was die Person dort
 * antwortet („lass Sport ab jetzt weg"), gilt damit für alle folgenden Läufe.
 *
 * Archiviert ist kein Ende: wer den Chat nur aus der Liste räumt, will die
 * Aufgabe behalten — der Lauf setzt ihn fort und holt ihn zurück in die Liste.
 * Papierkorb, endgültig gelöscht, temporär oder ein anderes Projekt als das der
 * Aufgabe heissen dagegen: neuer Chat.
 */
import { randomUUID } from 'node:crypto';

import { sanitizeMentionTokens } from '@gruenerator/shared/utils';

import { type RecurringTask } from '../../database/schema/recurringTasks.js';
import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import {
  applyCompaction,
  pruneMessages,
} from '../../routes/chat/services/contextPruningService.js';
import { createMessage } from '../../routes/chat/services/threadPersistenceService.js';
import { createLogger } from '../../utils/logger.js';
import { upsertThreadRecallPoint } from '../chat/threadRecallEmbeddingService.js';
import { acquireThreadRun } from '../chat/threadRunLock.js';
import { ownsThreadSql } from '../groups/projectThreadScope.js';

import { formatNextRun } from './recurringTaskLabels.js';

import type { HeadlessTurnHistory } from '../../routes/chat/services/agenticLoop/runHeadlessAgenticTurn.js';
import type { ModelMessage } from 'ai';

const log = createLogger('recurringTaskThread');

/** Ein Turn endet spätestens nach 6 Minuten; so lange wartet ein Lauf höchstens. */
const BUSY_WAIT_MS = 6 * 60_000;
const BUSY_POLL_MS = 3_000;

/** Kennzeichnet beide Zeilen eines Laufs in `chat_messages.tool_results`. */
export function runRowMetadata(task: RecurringTask): Record<string, unknown> {
  return { recurringTaskId: task.id };
}

export interface TaskThread {
  id: string;
  archived: boolean;
}

/** Der gemerkte Chat, wenn er noch zur Aufgabe passt; sonst `null` (→ neuer Chat). */
export async function findTaskThread(
  task: RecurringTask,
  groupId: string | null
): Promise<TaskThread | null> {
  // `thread_id` frisch lesen statt aus der geclaimten Zeile: ein Handlauf kann
  // den Chat zwischen Claim und Zustellung gewechselt haben.
  const rows = await getPostgresInstance().query<{ id: string; status: string | null }>(
    `SELECT t.id, t.status
       FROM recurring_tasks rt
       JOIN chat_threads t ON t.id = rt.thread_id
      WHERE rt.id = $1 AND rt.deleted_at IS NULL AND t.deleted_at IS NULL
        AND t.is_temporary = FALSE
        AND t.group_id IS NOT DISTINCT FROM $3::uuid
        AND ${ownsThreadSql('t', '$2')}`,
    [task.id, task.user_id, groupId]
  );
  const row = rows[0];
  return row ? { id: row.id, archived: row.status === 'archived' } : null;
}

/** Vor dem Speichern eines Ergebnisses, das private Inhalte gelesen hat (routes/chat/services/privateTurn.ts). */
export async function markTaskThreadPrivate(threadId: string): Promise<void> {
  await getPostgresInstance().query(
    `UPDATE chat_threads SET holds_private_content = TRUE WHERE id = $1`,
    [threadId]
  );
}

export async function rememberTaskThread(taskId: string, threadId: string): Promise<void> {
  await getPostgresInstance().query(`UPDATE recurring_tasks SET thread_id = $2 WHERE id = $1`, [
    taskId,
    threadId,
  ]);
}

interface ConversationRow {
  role: 'user' | 'assistant';
  content: string | null;
  user_id: string | null;
  created_at: Date;
  task_id: string | null;
}

export interface TaskConversation {
  history: HeadlessTurnHistory;
  /** Was die Person selbst getippt hat, älteste zuerst. */
  ownerMessages: string[];
}

/** Steht hinter der Anweisung, sobald ein Verlauf davor steht. */
const HISTORY_NOTE = `---
Dies ist ein weiterer automatischer Lauf dieser Aufgabe im selben Chat. Rückmeldungen der Person im Verlauf (was sie weglassen, ergänzen oder anders haben möchte) gelten dauerhaft und gehen der Anweisung vor — auch, wenn ein früheres Ergebnis sie nicht beachtet hat. Fragen, die dort schon beantwortet sind, beantwortest du nicht noch einmal. Frühere Ergebnisse sind keine Quelle und keine Vorlage: arbeite mit dem aktuellen Stand neu, übernimm keine Sätze daraus und liefere nur das Ergebnis dieses Laufs.`;

/**
 * Das Gespräch, wie der nächste Lauf es liest.
 *
 * **Nur die Besitzerin steuert.** In einem geteilten Chat schreiben andere mit,
 * und ein Lauf darf je nach Aufgabe selbst schreiben (`allow_writes`). Sobald
 * jemand anderes beteiligt war, bleiben deshalb nur ihre Nachrichten und die
 * Ergebnisse der Läufe übrig: Antworten des Chats an andere tragen deren
 * Vorgaben weiter, und die gespeicherte Zusammenfassung des Threads mischt alle.
 */
export async function loadTaskConversation(
  task: RecurringTask,
  threadId: string
): Promise<TaskConversation | null> {
  // Dieselbe Zeilenauswahl wie `countMessagesAfter`: `applyCompaction` schneidet
  // nach Anzahl, eine hier ausgelassene Zeile verschöbe den Schnitt.
  const rows = await getPostgresInstance().query<ConversationRow>(
    `SELECT role, content, user_id, created_at, tool_results->>'recurringTaskId' AS task_id
       FROM chat_messages
      WHERE thread_id = $1 AND status = 'complete' AND role IN ('user', 'assistant')
      ORDER BY created_at ASC`,
    [threadId]
  );
  const isRunRow = (r: ConversationRow) => r.task_id === task.id;
  const isOwnerText = (r: ConversationRow) =>
    r.role === 'user' && r.user_id === task.user_id && !isRunRow(r);
  const shared = rows.some((r) => r.role === 'user' && r.user_id !== task.user_id);
  const visible = shared ? rows.filter((r) => isRunRow(r) || isOwnerText(r)) : rows;

  const messages: ModelMessage[] = visible.map((r) => ({
    role: r.role,
    // Die Anweisung eines früheren Laufs kann inzwischen geändert sein und ist
    // keine Rückmeldung — sie bleibt nur als Datumsmarke stehen.
    content:
      r.role === 'user' && isRunRow(r)
        ? `[Automatischer Lauf vom ${formatNextRun(r.created_at.toISOString(), task.locale)}]`
        : sanitizeMentionTokens(r.content ?? '', 'label'),
  }));
  if (messages.length === 0) return null;

  const pruned = pruneMessages(messages);
  const compacted = shared
    ? { messages: pruned, systemMessage: '' }
    : await applyCompaction(threadId, pruned as { role: string; content: string }[], '');

  return {
    history: {
      threadId,
      messages: (compacted.messages as ModelMessage[]).filter(
        (m) => typeof m.content !== 'string' || m.content.trim() !== ''
      ),
      systemSuffix: compacted.systemMessage,
      note: HISTORY_NOTE,
    },
    ownerMessages: visible
      .filter(isOwnerText)
      .map((r) => sanitizeMentionTokens(r.content ?? '', 'label').trim())
      .filter(Boolean),
  };
}

const VERIFY_FEEDBACK_CHARS = 500;
const VERIFY_MESSAGE_CHARS = 200;

/**
 * Die Ergebnis-Prüfung misst gegen die Aufgabe. Ohne die Rückmeldungen
 * beanstandete sie genau das, was die Person abbestellt hat, und die
 * Reparatur-Runde schriebe es wieder hinein. Vorangestellt, weil die Prüfung
 * nur den Anfang liest; die jüngsten zuerst.
 */
export function verifyInstructionWithFeedback(
  instruction: string,
  ownerMessages: string[]
): string {
  const lines: string[] = [];
  let used = 0;
  for (const message of [...ownerMessages].reverse()) {
    const line = `- ${message.replace(/\s+/g, ' ').slice(0, VERIFY_MESSAGE_CHARS)}`;
    if (used + line.length > VERIFY_FEEDBACK_CHARS) break;
    lines.push(line);
    used += line.length;
  }
  if (lines.length === 0) return instruction;
  return `Nachrichten der Person nach früheren Läufen (Änderungswünsche darin gehen der Aufgabe vor, Fragen darin sind schon beantwortet):
${lines.join('\n')}

Die Aufgabe selbst:
${instruction}`;
}

/**
 * Hängt Anweisung und Ergebnis an den Chat an. `false`, wenn der Chat
 * inzwischen nicht mehr zur Aufgabe passt — dann legt der Aufrufer einen neuen an.
 *
 * Läuft dort gerade ein Turn, wartet der Lauf dessen Ende ab (`acquireThreadRun`
 * unter eigenem Halter: der Turn der Person gewinnt). Schriebe er dazwischen,
 * stünde sein Ergebnis hinter der noch leeren Antwortzeile, und ein Neuladen
 * erkennte den laufenden Turn nicht mehr als letzte Nachricht.
 */
export async function appendToTaskThread(
  task: RecurringTask,
  groupId: string | null,
  thread: TaskThread,
  content: string,
  privateContent = false
): Promise<boolean> {
  const holder = `recurring-task:${task.id}`;
  const deadline = Date.now() + BUSY_WAIT_MS;
  let lease = await acquireThreadRun(thread.id, holder, randomUUID());
  while (!lease && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, BUSY_POLL_MS));
    lease = await acquireThreadRun(thread.id, holder, randomUUID());
  }
  // Nach der Frist trotzdem schreiben: eigene Zeilen überschreiben nichts, ein
  // verworfenes Ergebnis wäre der größere Schaden.
  if (!lease) log.warn(`Task ${task.id}: chat ${thread.id} still busy, delivering anyway`);
  try {
    // Während des Laufs oder des Wartens kann der Chat gelöscht worden sein.
    const current = await findTaskThread(task, groupId);
    if (current?.id !== thread.id) return false;
    if (privateContent) await markTaskThreadPrivate(thread.id);

    await createMessage(thread.id, 'user', task.instruction, runRowMetadata(task), task.user_id);
    await createMessage(
      thread.id,
      'assistant',
      content,
      { intent: 'create_recurring_task', ...runRowMetadata(task) },
      task.user_id
    );
    await getPostgresInstance().query(
      `UPDATE chat_threads SET updated_at = NOW(), status = 'regular'
        WHERE id = $1 AND deleted_at IS NULL`,
      [thread.id]
    );
    if (current.archived) {
      // Archivieren löscht den Recall-Punkt; das Zurückholen baut ihn wieder auf.
      upsertThreadRecallPoint(thread.id).catch((err) =>
        log.warn(`Recall point for unarchived thread ${thread.id} failed:`, err)
      );
    }
    return true;
  } finally {
    await lease?.release();
  }
}
