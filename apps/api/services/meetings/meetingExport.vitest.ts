import { randomUUID } from 'node:crypto';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const boards = vi.hoisted(() => ({
  createBoardDocument: vi.fn(),
  postProcessBoardStructure: vi.fn((structure: unknown) => structure),
  seedNewBoardStructure: vi.fn(),
  removeNewBoardDocument: vi.fn(),
}));
const addBoardCards = vi.hoisted(() => vi.fn());
const getMeetingForWork = vi.hoisted(() => vi.fn());
const query = vi.hoisted(() => vi.fn());
vi.mock('../boards/BoardService.js', () => boards);
vi.mock('../boards/boardLiveWrites.js', () => ({ addBoardCards }));
vi.mock('./meetingRepository.js', () => ({ getMeetingForWork }));
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({
    query,
    transaction: (run: (tx: unknown) => unknown) => run({ query: async () => ({ rows: [] }) }),
  }),
}));

const { cardTitle, exportTasks } = await import('./meetingExport.js');

const BOARD = randomUUID();
const tasks = [
  { text: 'Unfallzahlen anfragen', person: 'Tarik' },
  { text: 'Raum buchen', person: null },
];
let recorded: { board_id: string; board_title: string } | null;
let earlier: { boardId: string; boardTitle: string } | null;
let inserted: unknown[][];

beforeEach(() => {
  vi.clearAllMocks();
  recorded = null;
  earlier = null;
  inserted = [];
  getMeetingForWork.mockResolvedValue({ row: { title: 'Fraktion', analysis: { tasks } } });
  boards.createBoardDocument.mockResolvedValue({ id: 'new', title: 'Fraktion' });
  query.mockImplementation(async (sql: string, params: unknown[]) => {
    if (sql.includes('INSERT INTO meeting_exports')) {
      inserted.push(params);
      return [];
    }
    if (sql.includes('WHERE e.id = $1')) return recorded ? [recorded] : [];
    if (sql.includes('FROM meeting_exports')) return earlier ? [earlier] : [];
    return [{ id: BOARD, title: 'Aufgaben' }];
  });
});
const run = (over: object = {}) =>
  exportTasks('m1', 'u1', {
    exportId: '7f0c6f38-5a53-4a5e-9d1e-0f6b3f3f0001',
    target: { kind: 'board', boardId: BOARD },
    confirmed: false,
    ...over,
  });

it('puts the name in front of the task, if there is one', () => {
  expect(tasks.map(cardTitle)).toEqual(['Tarik: Unfallzahlen anfragen', 'Raum buchen']);
});

describe('exportTasks', () => {
  it('writes one card per task and remembers it', async () => {
    expect(await run()).toEqual({ kind: 'ok', boardId: BOARD, boardTitle: 'Aufgaben' });
    const [board, cards, user] = addBoardCards.mock.calls[0] ?? [];
    expect([board, user]).toEqual([BOARD, 'u1']);
    expect(cards.map((c: { title: string }) => c.title)).toEqual(tasks.map(cardTitle));
    expect(inserted).toHaveLength(1);
  });

  it('gives the cards the same ids when the same export is sent again', async () => {
    await run();
    await run();
    const ids = addBoardCards.mock.calls.map(([, cards]) => cards.map((c: { id: string }) => c.id));
    expect(ids[0]).toEqual(ids[1]);
    expect(new Set(ids[0]).size).toBe(2);
  });

  it('only repeats the answer for an export that is already recorded', async () => {
    recorded = { board_id: BOARD, board_title: 'Aufgaben' };
    expect(await run()).toMatchObject({ kind: 'ok', boardId: BOARD });
    expect(addBoardCards).not.toHaveBeenCalled();
  });

  it('refuses a board it would not offer', async () => {
    const target = { kind: 'board', boardId: randomUUID() };
    expect(await run({ target })).toEqual({ kind: 'board_gone' });
    expect(addBoardCards).not.toHaveBeenCalled();
  });

  it('asks before exporting twice, and does it once confirmed', async () => {
    earlier = { boardId: 'b0', boardTitle: 'Mitte' };
    expect(await run()).toEqual({ kind: 'confirm', boardTitle: 'Mitte' });
    expect(addBoardCards).not.toHaveBeenCalled();
    expect(await run({ confirmed: true })).toMatchObject({ kind: 'ok' });
  });

  it('records nothing when the cards could not be written', async () => {
    addBoardCards.mockRejectedValueOnce(new Error('collab down'));
    expect(await run()).toEqual({ kind: 'failed' });
    expect(inserted).toEqual([]);
  });

  it('fills a new board with all cards in the first column', async () => {
    expect(await run({ target: { kind: 'new' } })).toEqual({
      kind: 'ok',
      boardId: 'new',
      boardTitle: 'Fraktion',
    });
    const structure = boards.seedNewBoardStructure.mock.calls[0]?.[1];
    expect(structure.statusOptions.map((o: { name: string }) => o.name)).toEqual([
      'Offen',
      'In Arbeit',
      'Erledigt',
    ]);
    const first = structure.statusOptions[0].id;
    expect(structure.rows.every((r: { status: string }) => r.status === first)).toBe(true);
    expect(addBoardCards).not.toHaveBeenCalled();
  });

  it('removes a new board it could not fill', async () => {
    boards.seedNewBoardStructure.mockRejectedValueOnce(new Error('db'));
    expect(await run({ target: { kind: 'new' } })).toEqual({ kind: 'failed' });
    expect(boards.removeNewBoardDocument).toHaveBeenCalledWith('new');
    expect(inserted).toEqual([]);
  });

  it('has nothing to do without access or without tasks', async () => {
    getMeetingForWork.mockResolvedValueOnce(null);
    expect(await run()).toEqual({ kind: 'not_found' });
    getMeetingForWork.mockResolvedValueOnce({ row: { title: 'x', analysis: { tasks: [] } } });
    expect(await run()).toEqual({ kind: 'not_found' });
  });
});
