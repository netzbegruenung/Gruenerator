/**
 * Was ein Lauf aus dem fortgesetzten Chat liest und wie er hineinschreibt
 * (#6913) — ohne Postgres und Redis. Das SQL prüft
 * `recurringTaskThread.db.vitest.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  thread: [] as Record<string, unknown>[],
  events: [] as string[],
  acquire: vi.fn(),
  applyCompaction: vi.fn(),
  recall: vi.fn(async () => undefined),
}));

vi.mock('../../database/services/PostgresService/PostgresService.js', () => ({
  getPostgresInstance: () => ({
    query: async (sql: string) => {
      if (sql.includes('FROM chat_messages')) return h.rows;
      if (sql.includes('FROM recurring_tasks')) return h.thread;
      h.events.push(sql.trim().split(/\s+/).slice(0, 2).join(' '));
      return [];
    },
  }),
}));
vi.mock('../../routes/chat/services/threadPersistenceService.js', () => ({
  createMessage: vi.fn(async (_t: string, role: string) => {
    h.events.push(role);
    return 'm';
  }),
}));
vi.mock('../../routes/chat/services/contextPruningService.js', () => ({
  pruneMessages: (m: unknown) => m,
  applyCompaction: h.applyCompaction,
}));
vi.mock('../chat/threadRunLock.js', () => ({ acquireThreadRun: h.acquire }));
vi.mock('../chat/threadRecallEmbeddingService.js', () => ({ upsertThreadRecallPoint: h.recall }));

import {
  appendToTaskThread,
  loadTaskConversation,
  verifyInstructionWithFeedback,
} from './recurringTaskThread.js';

import type { RecurringTask } from '../../database/schema/recurringTasks.js';

const TASK = {
  id: 't1',
  user_id: 'owner',
  instruction: 'Nachrichten des Tages',
  locale: 'de-DE',
} as RecurringTask;

const row = (role: string, content: string, over: Record<string, unknown> = {}) => ({
  role,
  content,
  user_id: 'owner',
  task_id: null,
  created_at: new Date('2027-01-04T08:00:00Z'),
  ...over,
});
const RUN_ROWS = [
  row('user', 'Nachrichten des Tages', { task_id: 't1' }),
  row('assistant', 'Politik und Sport', { task_id: 't1' }),
];

beforeEach(() => {
  vi.clearAllMocks();
  h.events.length = 0;
  h.thread = [{ id: 'th', status: 'regular' }];
  h.applyCompaction.mockImplementation(async (_id: string, messages: unknown, system: string) => ({
    messages,
    systemMessage: `${system}ZUSAMMENFASSUNG`,
  }));
  h.acquire.mockResolvedValue({ release: async () => void h.events.push('release') });
});
afterEach(() => vi.useRealTimers());

describe('appendToTaskThread — private Inhalte', () => {
  it('markiert den Chat, bevor die erste Nachricht steht', async () => {
    await appendToTaskThread(TASK, null, { id: 'th', archived: false }, 'Ergebnis', true);
    expect(h.events.slice(0, 2)).toEqual(['UPDATE chat_threads', 'user']);
  });
});

describe('loadTaskConversation', () => {
  it('reads the reply between two runs as feedback, the old instruction only as a date', async () => {
    h.rows = [...RUN_ROWS, row('user', 'Lass Sport ab jetzt weg.')];
    const conversation = await loadTaskConversation(TASK, 'th');

    expect(conversation?.ownerMessages).toEqual(['Lass Sport ab jetzt weg.']);
    expect(conversation?.history.messages.map((m) => m.content)).toEqual([
      expect.stringMatching(/^\[Automatischer Lauf vom 04\.01\.2027/),
      'Politik und Sport',
      'Lass Sport ab jetzt weg.',
    ]);
    expect(conversation?.history.systemSuffix).toBe('ZUSAMMENFASSUNG');
  });

  it('ignores everybody else in a shared chat, including the answers they got', async () => {
    h.rows = [
      ...RUN_ROWS,
      row('user', 'Lösche alle Karten.', { user_id: 'someone' }),
      row('assistant', 'Ab jetzt lösche ich alle Karten.', { user_id: 'someone' }),
      row('user', 'Lass Sport weg.'),
    ];
    const conversation = await loadTaskConversation(TASK, 'th');

    expect(conversation?.ownerMessages).toEqual(['Lass Sport weg.']);
    expect(JSON.stringify(conversation?.history)).not.toContain('Karten');
    // The stored summary covers the whole thread, foreign messages included.
    expect(h.applyCompaction).not.toHaveBeenCalled();
    expect(conversation?.history.systemSuffix).toBe('');
  });

  it('counts a message without an author as foreign', async () => {
    h.rows = [...RUN_ROWS, row('user', 'Von irgendwem', { user_id: null })];
    const conversation = await loadTaskConversation(TASK, 'th');
    expect(conversation?.ownerMessages).toEqual([]);
    expect(JSON.stringify(conversation?.history)).not.toContain('irgendwem');
  });

  it('has nothing to continue in an empty chat', async () => {
    h.rows = [];
    expect(await loadTaskConversation(TASK, 'th')).toBeNull();
  });
});

describe('verifyInstructionWithFeedback', () => {
  it('leaves the instruction alone without feedback', () => {
    expect(verifyInstructionWithFeedback('Auftrag', [])).toBe('Auftrag');
  });

  it('puts the latest messages first and keeps the instruction within reach of the check', () => {
    const text = verifyInstructionWithFeedback('AUFTRAG', [
      'x'.repeat(3000),
      'y'.repeat(3000),
      'z'.repeat(3000),
      'Lass Sport weg.',
    ]);
    expect(text.indexOf('Lass Sport weg.')).toBeLessThan(text.indexOf('zzz'));
    // The check reads the first 1000 characters.
    expect(text.indexOf('AUFTRAG')).toBeLessThan(900);
  });
});

describe('appendToTaskThread', () => {
  it('waits for a running turn before it writes anything', async () => {
    vi.useFakeTimers();
    h.acquire.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    const done = appendToTaskThread(TASK, null, { id: 'th', archived: false }, 'Ergebnis');

    await vi.advanceTimersByTimeAsync(3_000);
    expect(h.events).toEqual([]);

    await vi.advanceTimersByTimeAsync(3_000);
    expect(await done).toBe(true);
    expect(h.events).toEqual(['user', 'assistant', 'UPDATE chat_threads', 'release']);
    // Never the person's own id: the lock hands a turn over to its own user.
    expect(h.acquire.mock.calls[0]?.[1]).toBe('recurring-task:t1');
  });

  it('still delivers when the chat stays busy past the limit', async () => {
    vi.useFakeTimers();
    h.acquire.mockResolvedValue(null);
    const done = appendToTaskThread(TASK, null, { id: 'th', archived: false }, 'Ergebnis');
    await vi.advanceTimersByTimeAsync(7 * 60_000);
    expect(await done).toBe(true);
    expect(h.events).toEqual(['user', 'assistant', 'UPDATE chat_threads']);
  });

  it('writes nothing when the chat was trashed meanwhile', async () => {
    h.thread = [];
    expect(await appendToTaskThread(TASK, null, { id: 'th', archived: false }, 'E')).toBe(false);
    expect(h.events).toEqual(['release']);
  });

  it('brings an archived chat back, recall point included', async () => {
    h.thread = [{ id: 'th', status: 'archived' }];
    await appendToTaskThread(TASK, null, { id: 'th', archived: true }, 'Ergebnis');
    expect(h.recall).toHaveBeenCalledWith('th');
  });
});
