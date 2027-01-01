/**
 * EXPERIMENTAL — executes one recurring task: run the assigned agent, deliver the
 * result (document / summary notification / new chat thread), and record the run.
 *
 * Seit #3221 läuft die Generierung über den VOLLEN agentischen Loop
 * (`runHeadlessAgenticTurn`: Budget, Stall-Guards, Quellen-Registry, kompletter
 * interner Werkzeugkatalog), mit Ergebnis-Prüfung und höchstens einer
 * Reparatur-Runde (`runVerifiedTurn`). Geliefert wird IMMER; das Verdikt steht
 * als `recurring_task_runs.verdict` im Verlauf.
 *
 * Der Loop wirft nie, sondern ersetzt harte Ausfälle durch Ersatztext — für
 * den Chat die ehrliche Auskunft, hier ein falsches Ergebnisdokument. Deshalb
 * entscheidet `degraded`, nicht der Text: 'no_answer' → Empty-Pfad,
 * 'aborted'/'failed' → Failed-Pfad, 'none' → prüfen und liefern.
 */
import { type RecurringTask } from '../../database/schema/recurringTasks.js';
import { hasAiConsent } from '../../middleware/requireAiConsent.js';
import {
  createMessage,
  createThread,
} from '../../routes/chat/services/threadPersistenceService.js';
import { createLogger } from '../../utils/logger.js';
import { runWithUserModelCostPolicy } from '../ai/modelCostPolicyResolver.js';
import { type RunVerdict } from '../backgroundRuns/runVerifier.js';
import {
  defaultVerifiedTurnDeps,
  runVerifiedTurn,
  type VerifiedTurnDeps,
} from '../backgroundRuns/verifiedTurn.js';
import { deriveTitle, type UserLocale } from '../boards/agentFlow/generate.js';
import { rruleStringToRecurrence } from '../boards/scheduleRecurrence.js';
import { createDocumentWithContent } from '../docs/DocGenerationService.js';
import { loadProjectRunContext, type ProjectRunContext } from '../groups/projectRunContext.js';
import { createNotification } from '../notifications/NotificationService.js';

import { isLastRun, lastRunNote } from './recurringEnd.js';
import {
  bumpRecurringFailureCount,
  finishRecurringTaskRun,
  resetRecurringFailureCount,
  setConsecutiveEmptyCount,
} from './recurringTasksRepository.js';
import {
  appendToTaskThread,
  findTaskThread,
  loadTaskConversation,
  markTaskThreadPrivate,
  rememberTaskThread,
  runRowMetadata,
  verifyInstructionWithFeedback,
} from './recurringTaskThread.js';

const log = createLogger('recurringTaskRunner');

/** Injizierbar (Repo-Muster: agenticRespondService, catalogAssembly), damit der
 *  Runner ohne Modell, DB und Redis prüfbar ist. */
export type RecurringRunnerDeps = VerifiedTurnDeps;

function preview(text: string, max = 140): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? clean.slice(0, max - 1) + '…' : clean;
}

/**
 * Der letzte Lauf einer Aufgabe mit Ende bekommt einen Hinweis an die
 * Anweisung. Geprüft wird nur gegen die reine Anweisung (`verifyInstruction`).
 */
export function withLastRunNote(task: RecurringTask, now: Date = new Date()): string {
  if (!task.ends_at) return task.instruction;
  const recurrence = rruleStringToRecurrence(task.rrule);
  if (!isLastRun(recurrence, task.timezone, now, task.ends_at)) return task.instruction;
  return `${task.instruction}\n\n${lastRunNote(task.ends_at, task.timezone)}`;
}

/**
 * Run a single recurring task end-to-end. Owns its own failure handling (records a
 * 'failed' run + fires agent_task_failed) so the worker loop can stay a thin drain.
 *
 * DE-Modellkosten-Regel (Plan 2026-12-15-de-modellkosten.md): der Lauf bekommt
 * serverseitig die Policy seines Besitzers — Instanz des Workers + Land aus den
 * verknüpften Anmeldeanbietern des Kontos. Bei gemeinsam genutzten Workern
 * kommt die Ursprungsinstanz aus dem Job (hier: die Instanz des API-Prozesses),
 * nie aus einem client-gelieferten Feld.
 */
export async function runRecurringTask(
  task: RecurringTask,
  /** Die beim Claim angelegte 'running'-Zeile, die dieser Lauf abschliesst. */
  runId: string,
  deps: RecurringRunnerDeps = defaultVerifiedTurnDeps
): Promise<void> {
  return runWithUserModelCostPolicy(task.user_id, () =>
    runRecurringTaskInternal(task, runId, deps)
  );
}

async function runRecurringTaskInternal(
  task: RecurringTask,
  runId: string,
  deps: RecurringRunnerDeps
): Promise<void> {
  const startedAt = Date.now();
  const userLocale: UserLocale = task.locale === 'de-AT' ? 'de-AT' : 'de-DE';
  const longForm = task.delivery !== 'summary';

  // Phase 1 — generation + delivery. A failure HERE is a genuine task failure.
  let delivered: { actionUrl: string | null; notifyTitle: string; notifyBody: string };
  let content: string;
  let verdict: RunVerdict | null = null;
  try {
    // Art.-9-Einwilligung: der Lauf hat keinen Request, `requireAiConsent`
    // sieht ihn nie. Ein Widerruf nach dem Anlegen muss auch hier greifen.
    if (!(await hasAiConsent(task.user_id))) {
      throw new Error('Für die KI-Funktionen fehlt die Einwilligung nach Art. 9 DSGVO.');
    }
    // Projekt der Aufgabe: nur mit aktiver Mitgliedschaft zur Laufzeit. Wer
    // ausgetreten ist (oder das Projekt weg ist), bekommt den Lauf ohne
    // Projektmaterial — nie das Wissen eines Projekts, das ihm nicht mehr offensteht.
    let project: ProjectRunContext | null = null;
    let deliverGroupId: string | null = null;
    let projectLoadFailed = false;
    if (task.group_id) {
      try {
        project = await loadProjectRunContext(task.group_id, task.user_id);
      } catch (e) {
        projectLoadFailed = true;
        log.warn(`Recurring task ${task.id}: project context failed (running without):`, e);
      }
      if (project) deliverGroupId = task.group_id;
      else
        log.warn(
          `Recurring task ${task.id}: owner is no active member of project ${task.group_id} — running without project context`
        );
    }
    // Im selben Chat weiter (#6913): der Lauf liest, was dort seither steht. Ein
    // Lesefehler lässt den Lauf scheitern statt ihn ohne die Rückmeldungen der
    // Person laufen zu lassen.
    const continued = continuesThread(task) ? await findTaskThread(task, deliverGroupId) : null;
    const conversation = continued ? await loadTaskConversation(task, continued.id) : null;
    const {
      turn,
      content: verified,
      verdict: v,
      privateContent,
    } = await runVerifiedTurn(
      {
        instruction: withLastRunNote(task),
        userId: task.user_id,
        agentId: task.agent_identifier,
        userLocale,
        longForm,
        slotLabel: `recurring-task-${task.id}`,
        // Honor the bound agent's tool selection; the default universal agent
        // (no agent_identifier) keeps the full tool set.
        restrictToAgentTools: !!task.agent_identifier,
        // Opt-in der Aufgabe: create-artige Confirm-Aktionen (z. B. add_card)
        // dürfen im Hintergrund direkt laufen — es gäbe sonst niemanden, der
        // die Bestätigungskarte quittiert.
        allowWrites: task.allow_writes,
        ...(project && { project }),
        ...(conversation && { history: conversation.history }),
      },
      {
        verifyInstruction: verifyInstructionWithFeedback(
          task.instruction,
          conversation?.ownerMessages ?? []
        ),
      },
      deps
    );

    // Ersatztext des Nie-Werfen-Vertrags ist KEIN Ergebnis. 'aborted'/'failed'
    // gehen in den bestehenden Catch (wie früher ein Timeout des alten Kerns).
    if (turn.degraded === 'aborted' || turn.degraded === 'failed') {
      // Der Klartext-Grund landet im Verlauf. „agentic turn degraded: failed"
      // sagt der Person nicht, dass ihr Agent eine Rückfrage stellen wollte.
      throw new Error(turn.degradedReason ?? `agentic turn degraded: ${turn.degraded}`);
    }
    content = verified;
    verdict = v;

    // Empty-suppression: nothing to deliver → record 'empty', bump the counter,
    // do NOT notify (avoids recurring noise). Output resets the counter.
    // Leeres hat `runVerifiedTurn` gar nicht erst geprüft.
    if (!content) {
      const emptyStreak = task.consecutive_empty_count + 1;
      await setConsecutiveEmptyCount(task.id, emptyStreak);
      // Leer ist kein Fehler — es beendet aber die Fehlerserie.
      await resetRecurringFailureCount(task.id);
      await finishRecurringTaskRun({
        runId,
        status: 'empty',
        durationMs: Date.now() - startedAt,
      });
      // Nicht bei jedem Lauf melden (das war der Grund für die Unterdrückung),
      // aber eine Aufgabe, die dauerhaft nichts findet, ist meist falsch
      // formuliert und soll nicht schweigend weiterlaufen.
      if (emptyStreak === 3 || emptyStreak === 10) {
        await createNotification({
          userId: task.user_id,
          type: 'agent_task_completed',
          title: `Seit ${emptyStreak} Läufen ohne Ergebnis: ${task.title}`,
          body: 'Der Grünerator hat nichts Neues gefunden. Vielleicht ist die Anweisung zu eng gefasst.',
          actionUrl: `/wiederkehrend?task=${task.id}`,
          metadata: { taskId: task.id },
          groupKey: `recurring-task-${task.id}`,
          channelOverride: { email: false },
        }).catch((e) => log.error(`Failed to notify empty streak for ${task.id}:`, e as Error));
      }
      log.info(`Recurring task ${task.id} produced no output (empty run)`);
      return;
    }

    delivered = await deliver(task, content, deliverGroupId, {
      // Ohne das Projekt, das nur gerade nicht ladbar war, ist dieser Chat ein
      // Ausweich — die nächsten Läufe sollen in den bisherigen zurückfinden.
      rememberThread: !projectLoadFailed,
      privateContent,
    });
  } catch (error) {
    const err = error as Error;
    log.error(`Recurring task ${task.id} failed:`, err);
    await finishRecurringTaskRun({
      runId,
      status: 'failed',
      error: err.message,
      durationMs: Date.now() - startedAt,
    }).catch((e) => log.error(`Failed to record failed run for ${task.id}:`, e as Error));
    // Drei Fehlschläge in Folge schalten die Aufgabe ab: sonst läuft ein
    // dauerhafter Fehler (gelöschtes Notebook, kaputte Anweisung) für immer
    // weiter und kostet bei jedem Termin Modellzeit.
    const failure = await bumpRecurringFailureCount(task.id).catch((e) => {
      log.error(`Failed to bump failure count for ${task.id}:`, e as Error);
      return { count: 0, paused: false };
    });
    if (failure.paused) {
      await createNotification({
        userId: task.user_id,
        type: 'agent_task_failed',
        title: `Aufgabe pausiert: ${task.title}`,
        body: 'Drei Läufe in Folge sind fehlgeschlagen. Die Aufgabe wurde angehalten — prüfe die Anweisung und aktiviere sie wieder.',
        actionUrl: `/wiederkehrend?task=${task.id}`,
        metadata: { taskId: task.id },
        groupKey: `recurring-task-${task.id}`,
      }).catch((e) => log.error(`Failed to notify auto-pause for ${task.id}:`, e as Error));
      return;
    }
    await createNotification({
      userId: task.user_id,
      type: 'agent_task_failed',
      title: `Wiederkehrende Aufgabe fehlgeschlagen: ${task.title}`,
      body: 'Ein geplanter Lauf konnte nicht ausgeführt werden. Bitte prüfe die Aufgabe.',
      // Ohne actionUrl rendert das Web keinen Aktionsknopf — der Hinweis
      // „prüfe die Aufgabe" führte sonst nirgendwohin.
      actionUrl: `/wiederkehrend?task=${task.id}`,
      metadata: { taskId: task.id },
      groupKey: `recurring-task-${task.id}`,
    }).catch((e) => log.error(`Failed to notify failure for ${task.id}:`, e as Error));
    return;
  }

  // Phase 2 — bookkeeping. The artifact is already delivered; a failure here must
  // NOT be recorded as a failed run (that would double-count + falsely alarm the
  // user). Best-effort: log and move on.
  try {
    await setConsecutiveEmptyCount(task.id, 0);
    await resetRecurringFailureCount(task.id);
    await finishRecurringTaskRun({
      runId,
      status: 'completed',
      resultsSummary: task.delivery === 'summary' ? content : preview(content, 280),
      resultUrl: delivered.actionUrl,
      durationMs: Date.now() - startedAt,
      verdict,
    });
    await createNotification({
      userId: task.user_id,
      type: 'agent_task_completed',
      title: delivered.notifyTitle,
      body: delivered.notifyBody,
      ...(delivered.actionUrl != null && { actionUrl: delivered.actionUrl }),
      metadata: { taskId: task.id, delivery: task.delivery },
      groupKey: `recurring-task-${task.id}`,
      // The per-task toggle can only SUPPRESS the completion email; when on it
      // defers to the user's global prefs (never forces past a global opt-out).
      ...(task.email_notify ? {} : { channelOverride: { email: false } }),
    });
    log.info(`Recurring task ${task.id} completed (${task.delivery})`);
  } catch (error) {
    log.error(
      `Recurring task ${task.id} delivered but post-run bookkeeping failed:`,
      error as Error
    );
  }
}

/** Nur die Zustellung in den Chat kennt einen Chat, den ein Lauf fortsetzen kann. */
function continuesThread(task: RecurringTask): boolean {
  return task.delivery === 'thread' && task.continue_thread;
}

function threadResult(task: RecurringTask, threadId: string) {
  return {
    actionUrl: `/chat/${threadId}`,
    notifyTitle: `Neues Ergebnis: ${task.title}`,
    notifyBody: 'Der Grünerator hat deine wiederkehrende Aufgabe im Chat beantwortet.',
  };
}

/** Deliver the generated content per the task's delivery method. */
async function deliver(
  task: RecurringTask,
  content: string,
  groupId: string | null,
  opts: { rememberThread: boolean; privateContent: boolean }
): Promise<{ actionUrl: string | null; notifyTitle: string; notifyBody: string }> {
  if (task.delivery === 'document') {
    const docTitle = deriveTitle(task.title, content);
    const doc = await createDocumentWithContent(docTitle, content, 'blank', task.user_id, 'job');
    return {
      actionUrl: `/office/${doc.id}`,
      notifyTitle: `Dein Dokument ist fertig: ${docTitle}`,
      notifyBody:
        'Der Grünerator hat deine wiederkehrende Aufgabe erledigt. Öffne das Dokument, um das Ergebnis zu sehen.',
    };
  }

  if (task.delivery === 'thread') {
    const continues = continuesThread(task);
    const existing = continues ? await findTaskThread(task, groupId) : null;
    if (
      existing &&
      (await appendToTaskThread(task, groupId, existing, content, opts.privateContent))
    ) {
      return threadResult(task, existing.id);
    }
    const agentId = task.agent_identifier ?? 'gruenerator-universal';
    // Im Projekt nur, wenn der Lauf Projektmaterial bekam (Mitgliedschaft geprüft).
    const thread =
      groupId != null
        ? await createThread(task.user_id, agentId, task.title, 'chat', {
            groupId,
            createdVia: 'job',
          })
        : await createThread(task.user_id, agentId, task.title, 'chat', { createdVia: 'job' });
    if (opts.privateContent) await markTaskThreadPrivate(thread.id);
    const rowMeta = continues ? runRowMetadata(task) : undefined;
    await createMessage(thread.id, 'user', task.instruction, rowMeta, task.user_id);
    await createMessage(
      thread.id,
      'assistant',
      content,
      { intent: 'create_recurring_task', ...rowMeta },
      task.user_id
    );
    if (continues && opts.rememberThread) await rememberTaskThread(task.id, thread.id);
    return threadResult(task, thread.id);
  }

  // summary: the generated text IS the deliverable (in-app + email body).
  return {
    actionUrl: null,
    notifyTitle: task.title,
    notifyBody: preview(content, 480),
  };
}
