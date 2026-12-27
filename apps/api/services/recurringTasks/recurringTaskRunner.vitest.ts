/**
 * Der Recurring-Runner nach dem Umbau auf den headless Loop (#3221) — die
 * Mapping-Tabelle degraded→Pfad, die EINE Reparatur-Runde und die
 * Verdikt-Buchführung. Modell/Loop kommen über die Deps-Injektion, die
 * Delivery-/Buchführungs-Module über vi.mock.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const {
  finishRun,
  setEmptyCount,
  bumpFailure,
  resetFailure,
  notify,
  createDoc,
  createThreadMock,
  createMessageMock,
  consent,
  loadProject,
  findThread,
  loadConversation,
  appendToThread,
  rememberThread,
  markPrivate,
} = vi.hoisted(() => ({
  finishRun: vi.fn(async () => {}),
  setEmptyCount: vi.fn(async () => {}),
  bumpFailure: vi.fn(async () => ({ count: 1, paused: false })),
  resetFailure: vi.fn(async () => {}),
  notify: vi.fn(async (_notification: { type: string; title: string }) => {}),
  createDoc: vi.fn(async () => ({ id: 'doc-1' })),
  createThreadMock: vi.fn(async () => ({ id: 'thread-1' })),
  createMessageMock: vi.fn(async () => ({})),
  consent: vi.fn(async () => true),
  loadProject: vi.fn(async (): Promise<unknown> => null),
  findThread: vi.fn(async (): Promise<unknown> => null),
  loadConversation: vi.fn(async (): Promise<unknown> => null),
  appendToThread: vi.fn(async () => true),
  rememberThread: vi.fn(async () => {}),
  markPrivate: vi.fn(async (_threadId: string) => {}),
}));

vi.mock('./recurringTasksRepository.js', () => ({
  finishRecurringTaskRun: finishRun,
  setConsecutiveEmptyCount: setEmptyCount,
  bumpRecurringFailureCount: bumpFailure,
  resetRecurringFailureCount: resetFailure,
}));
vi.mock('../notifications/NotificationService.js', () => ({ createNotification: notify }));
vi.mock('../docs/DocGenerationService.js', () => ({ createDocumentWithContent: createDoc }));
vi.mock('../../routes/chat/services/threadPersistenceService.js', () => ({
  createThread: createThreadMock,
  createMessage: createMessageMock,
}));

vi.mock('./recurringTaskThread.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  findTaskThread: findThread,
  loadTaskConversation: loadConversation,
  appendToTaskThread: appendToThread,
  rememberTaskThread: rememberThread,
  markTaskThreadPrivate: markPrivate,
}));
vi.mock('../groups/projectRunContext.js', () => ({ loadProjectRunContext: loadProject }));
vi.mock('../../middleware/requireAiConsent.js', () => ({ hasAiConsent: consent }));

import { runRecurringTask, type RecurringRunnerDeps } from './recurringTaskRunner.js';

/** Die beim Claim angelegte 'running'-Zeile, die der Lauf abschliesst. */
const RUN_ID = 'run-1';

import type { RecurringTask } from '../../database/schema/recurringTasks.js';
import type { HeadlessTurnResult } from '../../routes/chat/services/agenticLoop/runHeadlessAgenticTurn.js';

function task(overrides: Partial<RecurringTask> = {}): RecurringTask {
  return {
    id: 't1',
    user_id: 'user-1',
    agent_identifier: null,
    title: 'Wochenbericht',
    instruction: 'Fasse die Woche zusammen.',
    delivery: 'document',
    email_notify: true,
    allow_writes: false,
    rrule: 'FREQ=WEEKLY',
    timezone: 'Europe/Berlin',
    enabled: true,
    locale: 'de-DE',
    config: null,
    consecutive_empty_count: 0,
    group_id: null,
    next_run_at: new Date(),
    last_run_at: null,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  } as RecurringTask;
}

function turn(overrides: Partial<HeadlessTurnResult> = {}): HeadlessTurnResult {
  return {
    text: '# Bericht\n\nAlles gut.',
    degraded: 'none',
    degradedReason: null,
    steps: [],
    citations: [],
    sources: [],
    modelName: 'mistral-medium-2604',
    privateContent: false,
    ...overrides,
  };
}

function makeDeps(opts: {
  turns: HeadlessTurnResult[];
  verdicts?: Array<{ ok: boolean; hint?: string }>;
}): RecurringRunnerDeps & {
  runTurnMock: ReturnType<typeof vi.fn>;
  verifyMock: ReturnType<typeof vi.fn>;
} {
  let turnIdx = 0;
  let verdictIdx = 0;
  const runTurnMock = vi.fn(async () => opts.turns[Math.min(turnIdx++, opts.turns.length - 1)]!);
  const verifyMock = vi.fn(
    async () =>
      (opts.verdicts ?? [{ ok: true }])[
        Math.min(verdictIdx++, (opts.verdicts ?? [{ ok: true }]).length - 1)
      ]!
  );
  return {
    runTurn: runTurnMock as never,
    verify: verifyMock as never,
    runTurnMock,
    verifyMock,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  consent.mockResolvedValue(true);
});

describe('runRecurringTask — Art.-9-Einwilligung', () => {
  it('ohne Einwilligung kein Modellaufruf, Lauf als gescheitert verbucht', async () => {
    consent.mockResolvedValue(false);
    const deps = makeDeps({ turns: [turn()] });
    await runRecurringTask(task(), RUN_ID, deps);

    expect(consent).toHaveBeenCalledWith('user-1');
    expect(deps.runTurnMock).not.toHaveBeenCalled();
    expect(createDoc).not.toHaveBeenCalled();
    expect(finishRun).toHaveBeenCalledWith(
      expect.objectContaining({
        runId: RUN_ID,
        status: 'failed',
        error: expect.stringContaining('Einwilligung'),
      })
    );
  });
});

describe('runRecurringTask — Mapping degraded→Pfad', () => {
  it('no_answer → Empty-Pfad: Zähler hoch, kein Verify, keine Notification', async () => {
    const deps = makeDeps({ turns: [turn({ degraded: 'no_answer', text: '' })] });
    await runRecurringTask(task(), RUN_ID, deps);

    expect(setEmptyCount).toHaveBeenCalledWith('t1', 1);
    expect(finishRun).toHaveBeenCalledWith(expect.objectContaining({ status: 'empty' }));
    expect(deps.verifyMock).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
    expect(createDoc).not.toHaveBeenCalled();
  });

  it('failed/aborted → Failed-Pfad: kein Ersatztext als Dokument, Failure-Notification', async () => {
    const deps = makeDeps({
      turns: [turn({ degraded: 'aborted', text: 'Die Antwort wurde abgebrochen…' })],
    });
    await runRecurringTask(task(), RUN_ID, deps);

    expect(createDoc).not.toHaveBeenCalled();
    expect(finishRun).toHaveBeenCalledWith(
      expect.objectContaining({
        runId: RUN_ID,
        status: 'failed',
        error: expect.stringContaining('aborted'),
      })
    );
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'agent_task_failed' }));
  });

  it('pausiert die Aufgabe nach drei Fehlschlägen — mit eigener Meldung', async () => {
    bumpFailure.mockResolvedValueOnce({ count: 3, paused: true });
    const deps = makeDeps({ turns: [turn({ degraded: 'failed', text: '' })] });
    await runRecurringTask(task(), RUN_ID, deps);

    const titles = notify.mock.calls.map((c) => c[0].title);
    expect(titles.some((t) => t.includes('pausiert'))).toBe(true);
    // Nicht zweimal melden: die Pausen-Meldung ersetzt die gewöhnliche.
    expect(titles.some((t) => t.includes('fehlgeschlagen:'))).toBe(false);
  });

  it('beendet die Fehlerserie nach einem gelungenen Lauf', async () => {
    const deps = makeDeps({ turns: [turn()], verdicts: [{ ok: true }] });
    await runRecurringTask(task(), RUN_ID, deps);
    expect(resetFailure).toHaveBeenCalledWith('t1');
  });

  it('schreibt den Klartext-Grund in den Verlauf statt „degraded: failed"', async () => {
    const deps = makeDeps({
      turns: [
        turn({
          degraded: 'failed',
          text: '',
          degradedReason:
            'Der Agent brauchte eine Rückfrage: „Welcher Kreisverband?" — formuliere die Anweisung eindeutiger.',
        }),
      ],
    });
    await runRecurringTask(task(), RUN_ID, deps);

    expect(finishRun).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'failed',
        error: expect.stringContaining('Welcher Kreisverband?'),
      })
    );
  });

  it('none → verifizieren, liefern, Verdikt im Run-Protokoll', async () => {
    const deps = makeDeps({ turns: [turn()], verdicts: [{ ok: true }] });
    await runRecurringTask(task(), RUN_ID, deps);

    expect(deps.verifyMock).toHaveBeenCalledTimes(1);
    expect(createDoc).toHaveBeenCalledTimes(1);
    expect(setEmptyCount).toHaveBeenCalledWith('t1', 0);
    expect(finishRun).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'completed', verdict: { ok: true } })
    );
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'agent_task_completed' }));
  });
});

describe('runRecurringTask — die EINE Reparatur-Runde', () => {
  it('beanstandet + Hinweis → genau ein zweiter Lauf mit feedback, Zweitverdikt zählt', async () => {
    const deps = makeDeps({
      turns: [turn({ text: 'Erster Entwurf' }), turn({ text: 'Besserer Entwurf' })],
      verdicts: [{ ok: false, hint: 'Thema verfehlt' }, { ok: true }],
    });
    await runRecurringTask(task(), RUN_ID, deps);

    expect(deps.runTurnMock).toHaveBeenCalledTimes(2);
    const secondCall = deps.runTurnMock.mock.calls[1]![0] as Record<string, unknown>;
    expect(secondCall.feedback).toEqual({ hint: 'Thema verfehlt', priorDraft: 'Erster Entwurf' });
    expect(deps.verifyMock).toHaveBeenCalledTimes(2);
    // Geliefert wird der reparierte Entwurf.
    expect(createDoc).toHaveBeenCalledWith(
      expect.any(String),
      'Besserer Entwurf',
      'blank',
      'user-1',
      'job'
    );
    expect(finishRun).toHaveBeenCalledWith(
      expect.objectContaining({ verdict: { ok: true, repaired: true } })
    );
  });

  it('degradierte Reparatur → Erstentwurf wird geliefert, repaired: false', async () => {
    const deps = makeDeps({
      turns: [turn({ text: 'Erster Entwurf' }), turn({ degraded: 'failed', text: '' })],
      verdicts: [{ ok: false, hint: 'zu knapp' }],
    });
    await runRecurringTask(task(), RUN_ID, deps);

    expect(createDoc).toHaveBeenCalledWith(
      expect.any(String),
      'Erster Entwurf',
      'blank',
      'user-1',
      'job'
    );
    expect(finishRun).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'completed',
        verdict: { ok: false, hint: 'zu knapp', repaired: false },
      })
    );
  });

  it('beanstandet OHNE Hinweis → keine Reparatur, trotzdem geliefert', async () => {
    const deps = makeDeps({ turns: [turn()], verdicts: [{ ok: false }] });
    await runRecurringTask(task(), RUN_ID, deps);

    expect(deps.runTurnMock).toHaveBeenCalledTimes(1);
    expect(createDoc).toHaveBeenCalledTimes(1);
    expect(finishRun).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'completed', verdict: { ok: false } })
    );
  });
});

describe('runRecurringTask — Delivery unverändert', () => {
  it('thread-Delivery legt Thread + zwei Nachrichten an', async () => {
    const deps = makeDeps({ turns: [turn()] });
    await runRecurringTask(task({ delivery: 'thread' }), RUN_ID, deps);

    expect(createThreadMock).toHaveBeenCalledWith(
      'user-1',
      'gruenerator-universal',
      'Wochenbericht',
      'chat',
      { createdVia: 'job' }
    );
    expect(createMessageMock).toHaveBeenCalledTimes(2);
    expect(finishRun).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'completed', resultUrl: '/chat/thread-1' })
    );
  });

  it('markiert den neuen Chat vor dem Speichern, auch wenn nur der erste Entwurf las', async () => {
    const deps = makeDeps({
      turns: [turn({ privateContent: true }), turn({ text: 'Besser' })],
      verdicts: [{ ok: false, hint: 'zu knapp' }, { ok: true }],
    });
    await runRecurringTask(task({ delivery: 'thread' }), RUN_ID, deps);

    expect(deps.runTurnMock.mock.calls[1]![0]).toMatchObject({ privateContent: true });
    expect(markPrivate).toHaveBeenCalledWith('thread-1');
    expect(markPrivate.mock.invocationCallOrder[0]).toBeLessThan(
      createMessageMock.mock.invocationCallOrder[0]!
    );
  });

  it('gebundener Agent reicht restrictToAgentTools durch', async () => {
    const deps = makeDeps({ turns: [turn()] });
    await runRecurringTask(task({ agent_identifier: 'mein-agent' }), RUN_ID, deps);

    const call = deps.runTurnMock.mock.calls[0]![0] as Record<string, unknown>;
    expect(call.agentId).toBe('mein-agent');
    expect(call.restrictToAgentTools).toBe(true);
  });

  it('allow_writes der Aufgabe reicht allowWrites an den headless Turn durch', async () => {
    const deps = makeDeps({ turns: [turn()] });
    await runRecurringTask(task({ allow_writes: true }), RUN_ID, deps);

    const call = deps.runTurnMock.mock.calls[0]![0] as Record<string, unknown>;
    expect(call.allowWrites).toBe(true);
  });

  it('ohne Opt-in bleibt allowWrites false', async () => {
    const deps = makeDeps({ turns: [turn()] });
    await runRecurringTask(task(), RUN_ID, deps);

    const call = deps.runTurnMock.mock.calls[0]![0] as Record<string, unknown>;
    expect(call.allowWrites).toBe(false);
  });
});

describe('runRecurringTask — Projekt der Aufgabe (#5939)', () => {
  const GROUP = '9d1f3a52-0000-4000-8000-000000000001';
  const ctx = {
    groupId: GROUP,
    projectInstructions: { projectName: 'KV', text: 'Duze alle.' },
    projectNotebookIds: [],
    projectRecipeIds: [],
    projectFileDocumentIds: [],
  };

  it('aktives Mitglied: Projektmaterial geht in den Lauf, der Thread liegt im Projekt', async () => {
    loadProject.mockResolvedValueOnce(ctx);
    const deps = makeDeps({ turns: [turn()] });
    await runRecurringTask(task({ group_id: GROUP, delivery: 'thread' }), RUN_ID, deps);

    expect(loadProject).toHaveBeenCalledWith(GROUP, 'user-1');
    const call = deps.runTurnMock.mock.calls[0]![0] as Record<string, unknown>;
    expect(call.project).toBe(ctx);
    expect(createThreadMock).toHaveBeenCalledWith(
      'user-1',
      'gruenerator-universal',
      'Wochenbericht',
      'chat',
      { groupId: GROUP, createdVia: 'job' }
    );
  });

  it('kein aktives Mitglied (loadProjectRunContext liefert null): Lauf ohne Projekt, Thread ohne Projekt', async () => {
    loadProject.mockResolvedValueOnce(null);
    const deps = makeDeps({ turns: [turn()] });
    await runRecurringTask(task({ group_id: GROUP, delivery: 'thread' }), RUN_ID, deps);

    const call = deps.runTurnMock.mock.calls[0]![0] as Record<string, unknown>;
    expect(call.project).toBeUndefined();
    expect(createThreadMock).toHaveBeenCalledWith(
      'user-1',
      'gruenerator-universal',
      'Wochenbericht',
      'chat',
      { createdVia: 'job' }
    );
    expect(finishRun).toHaveBeenCalledWith(expect.objectContaining({ status: 'completed' }));
  });

  it('Aufgabe ohne Projekt fragt die Mitgliedschaft gar nicht erst', async () => {
    const deps = makeDeps({ turns: [turn()] });
    await runRecurringTask(task(), RUN_ID, deps);
    expect(loadProject).not.toHaveBeenCalled();
  });
});

describe('runRecurringTask — letzter Lauf vor `ends_at`', () => {
  const DAILY = 'FREQ=DAILY;BYHOUR=9;BYMINUTE=0';

  // Feste Uhr: 10:00 Berlin. Mit der echten Uhr lag zwischen 8 und 9 Uhr der
  // heutige 9:00-Lauf noch innerhalb der Stunde bis `ends_at` (#6746).
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T09:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('der letzte Lauf bekommt den Hinweis in der Anweisung, geprüft wird gegen die reine', async () => {
    const deps = makeDeps({ turns: [turn()] });
    // Ende um 11:00 Berlin: der nächste Lauf (morgen 9:00) liegt dahinter.
    const endsAt = new Date(Date.now() + 60 * 60 * 1000);
    await runRecurringTask(task({ rrule: DAILY, ends_at: endsAt }), RUN_ID, deps);

    const params = deps.runTurnMock.mock.calls[0]![0] as { instruction: string };
    expect(params.instruction).toContain('Fasse die Woche zusammen.');
    expect(params.instruction).toContain('Dies ist der letzte Lauf dieser Aufgabe (endet am ');
    expect(deps.verifyMock).toHaveBeenCalledWith(
      expect.objectContaining({ instruction: 'Fasse die Woche zusammen.' })
    );
  });

  it('liegt nach diesem Lauf noch einer vor dem Ende, bleibt die Anweisung unverändert', async () => {
    const deps = makeDeps({ turns: [turn()] });
    const endsAt = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    await runRecurringTask(task({ rrule: DAILY, ends_at: endsAt }), RUN_ID, deps);
    const params = deps.runTurnMock.mock.calls[0]![0] as { instruction: string };
    expect(params.instruction).toBe('Fasse die Woche zusammen.');
  });

  it('ohne ends_at unverändert', async () => {
    const deps = makeDeps({ turns: [turn()] });
    await runRecurringTask(task({ rrule: DAILY, ends_at: null }), RUN_ID, deps);
    const params = deps.runTurnMock.mock.calls[0]![0] as { instruction: string };
    expect(params.instruction).toBe('Fasse die Woche zusammen.');
  });
});

describe('runRecurringTask — im selben Chat weiter (#6913)', () => {
  const continuing = (over: Partial<RecurringTask> = {}) =>
    task({ delivery: 'thread', continue_thread: true, ...over });
  const THREAD = { id: 'thread-alt', archived: false };

  it('erster Lauf: neuer Chat, und die Aufgabe merkt ihn sich', async () => {
    const deps = makeDeps({ turns: [turn()] });
    await runRecurringTask(continuing(), RUN_ID, deps);

    expect(deps.runTurnMock.mock.calls[0]![0]).not.toHaveProperty('history');
    expect(createThreadMock).toHaveBeenCalledTimes(1);
    expect(rememberThread).toHaveBeenCalledWith('t1', 'thread-1');
  });

  it('Folgelauf: liest den Verlauf, hängt an, und der Link führt in denselben Chat', async () => {
    const history = { messages: [], systemSuffix: '', note: 'N' };
    findThread.mockResolvedValueOnce(THREAD).mockResolvedValueOnce(THREAD);
    loadConversation.mockResolvedValueOnce({ history, ownerMessages: ['Lass Sport weg.'] });
    const deps = makeDeps({ turns: [turn()] });
    await runRecurringTask(continuing(), RUN_ID, deps);

    expect(deps.runTurnMock.mock.calls[0]![0]).toMatchObject({ history });
    // Sonst schriebe die Reparatur-Runde das Abbestellte wieder hinein.
    expect(deps.verifyMock.mock.calls[0]![0].instruction).toContain('Lass Sport weg.');
    expect(createThreadMock).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ actionUrl: '/chat/thread-alt' }));
  });

  it('Chat während des Laufs gelöscht: das Ergebnis kommt in einen neuen, gemerkten Chat', async () => {
    findThread.mockResolvedValueOnce(THREAD).mockResolvedValueOnce(THREAD);
    appendToThread.mockResolvedValueOnce(false);
    await runRecurringTask(continuing(), RUN_ID, makeDeps({ turns: [turn()] }));

    expect(rememberThread).toHaveBeenCalledWith('t1', 'thread-1');
    expect(finishRun).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'completed', resultUrl: '/chat/thread-1' })
    );
  });

  it('leerer Lauf schreibt nichts in den Chat', async () => {
    findThread.mockResolvedValueOnce(THREAD);
    await runRecurringTask(
      continuing(),
      RUN_ID,
      makeDeps({ turns: [turn({ text: '', degraded: 'no_answer' })] })
    );
    expect(appendToThread).not.toHaveBeenCalled();
    expect(finishRun).toHaveBeenCalledWith(expect.objectContaining({ status: 'empty' }));
  });

  it('Projekt gerade nicht ladbar: der Ausweich-Chat wird nicht gemerkt', async () => {
    loadProject.mockRejectedValueOnce(new Error('db weg'));
    await runRecurringTask(continuing({ group_id: 'g1' }), RUN_ID, makeDeps({ turns: [turn()] }));
    expect(createThreadMock).toHaveBeenCalledTimes(1);
    expect(rememberThread).not.toHaveBeenCalled();
  });

  it('gilt nur für die Zustellung in den Chat', async () => {
    await runRecurringTask(
      continuing({ delivery: 'document' }),
      RUN_ID,
      makeDeps({ turns: [turn()] })
    );
    expect(findThread).not.toHaveBeenCalled();
    expect(createDoc).toHaveBeenCalled();
  });
});
