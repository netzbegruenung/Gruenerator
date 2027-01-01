import { describe, expect, it, vi } from 'vitest';

import { FIELD_IDS, type BoardState } from './BoardService.js';
import { listMyOpenCards, openCardsAssignedTo, sortByDue } from './myOpenCards.js';

const { listUserBoards, loadBoardState } = vi.hoisted(() => ({
  listUserBoards: vi.fn(),
  loadBoardState: vi.fn(),
}));

vi.mock('./BoardService.js', async (importActual) => ({
  ...(await importActual<Record<string, unknown>>()),
  listUserBoards,
  loadBoardState,
}));

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

const assignee = (id: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify([{ id, name: 'X', avatarRobotId: 1, ...extra }]);

function board(
  options: Array<Record<string, unknown>>,
  rows: Array<Record<string, unknown>>
): BoardState {
  return {
    id: 'b1',
    title: 'Board',
    boardType: 'kanban',
    fields: [
      {
        id: FIELD_IDS.STATUS,
        name: 'Status',
        type: 'singleSelect',
        typeOptions: { options },
        order: 0,
      },
    ],
    rows: rows.map((cells, i) => ({ id: `r${i}`, cells, createdBy: ME, createdAt: '' })),
    views: [],
  };
}

describe('openCardsAssignedTo', () => {
  it('keeps open cards assigned to me by id and drops done, foreign and name-only cards', () => {
    const b = board(
      [
        { id: 'status-todo', name: 'Offen' },
        { id: 'status-x', name: 'Fertig gemacht', isDone: true },
      ],
      [
        {
          [FIELD_IDS.TITLE]: 'Mine open',
          [FIELD_IDS.STATUS]: 'status-todo',
          [FIELD_IDS.ASSIGNEE]: assignee(ME),
        },
        {
          [FIELD_IDS.TITLE]: 'Mine done',
          [FIELD_IDS.STATUS]: 'status-x',
          [FIELD_IDS.ASSIGNEE]: assignee(ME),
        },
        {
          [FIELD_IDS.TITLE]: 'Theirs',
          [FIELD_IDS.STATUS]: 'status-todo',
          [FIELD_IDS.ASSIGNEE]: assignee(OTHER),
        },
        {
          [FIELD_IDS.TITLE]: 'Name only',
          [FIELD_IDS.STATUS]: 'status-todo',
          [FIELD_IDS.ASSIGNEE]: 'Moritz',
        },
        {
          [FIELD_IDS.TITLE]: 'Agent',
          [FIELD_IDS.STATUS]: 'status-todo',
          [FIELD_IDS.ASSIGNEE]: assignee(ME, { agentId: 'a' }),
        },
      ]
    );
    expect(openCardsAssignedTo(b, ME).map((c) => c.title)).toEqual(['Mine open']);
  });

  it('adds unassigned cards only with a due date, and only on request', () => {
    const b = board(
      [{ id: 'status-todo', name: 'Offen' }],
      [
        { [FIELD_IDS.TITLE]: 'Dated', [FIELD_IDS.DUE_DATE]: '2026-11-06' },
        { [FIELD_IDS.TITLE]: 'Idea' },
        {
          [FIELD_IDS.TITLE]: 'Theirs',
          [FIELD_IDS.DUE_DATE]: '2026-11-06',
          [FIELD_IDS.ASSIGNEE]: assignee(OTHER),
        },
      ]
    );
    expect(openCardsAssignedTo(b, ME)).toEqual([]);
    expect(openCardsAssignedTo(b, ME, true).map((c) => c.title)).toEqual(['Dated']);
  });

  it('myOpenCards skips archived', () => {
    const b = board(
      [{ id: 'status-todo', name: 'Offen' }],
      [
        {
          [FIELD_IDS.TITLE]: 'Archived',
          [FIELD_IDS.STATUS]: 'status-todo',
          [FIELD_IDS.ASSIGNEE]: assignee(ME),
        },
      ]
    );
    b.rows[0] = { ...b.rows[0]!, archivedAt: '2026-12-01T00:00:00.000Z' };
    expect(openCardsAssignedTo(b, ME)).toEqual([]);
  });

  it('recognises legacy done columns by name', () => {
    const b = board(
      [
        { id: 'status-1', name: 'Offen' },
        { id: 'status-2', name: 'Erledigt' },
      ],
      [
        {
          [FIELD_IDS.TITLE]: 'Done',
          [FIELD_IDS.STATUS]: 'status-2',
          [FIELD_IDS.ASSIGNEE]: assignee(ME),
        },
      ]
    );
    expect(openCardsAssignedTo(b, ME)).toEqual([]);
  });

  it('reads the due day from date and datetime cells', () => {
    const b = board(
      [{ id: 's', name: 'Offen' }],
      [
        {
          [FIELD_IDS.TITLE]: 'A',
          [FIELD_IDS.STATUS]: 's',
          [FIELD_IDS.ASSIGNEE]: assignee(ME),
          [FIELD_IDS.DUE_DATE]: '2026-11-06T10:00:00Z',
        },
      ]
    );
    expect(openCardsAssignedTo(b, ME)[0]?.dueDate).toBe('2026-11-06');
  });
});

describe('sortByDue', () => {
  it('sorts earliest due first and undated last', () => {
    const c = (title: string, dueDate: string | null) => ({
      boardId: 'b',
      boardTitle: 'B',
      cardId: title,
      title,
      dueDate,
    });
    expect(
      sortByDue([c('none', null), c('late', '2026-11-20'), c('early', '2026-11-01')]).map(
        (x) => x.title
      )
    ).toEqual(['early', 'late', 'none']);
  });
});

describe('listMyOpenCards', () => {
  it('adds unassigned cards only on request and only from own boards', async () => {
    const rows = [undefined, '', '[]', assignee(ME), assignee(OTHER), 'Moritz'].map((who, i) => ({
      [FIELD_IDS.TITLE]: `Karte ${i}`,
      [FIELD_IDS.STATUS]: 's',
      [FIELD_IDS.DUE_DATE]: '2026-11-06',
      ...(who === undefined ? {} : { [FIELD_IDS.ASSIGNEE]: who }),
    }));
    listUserBoards.mockResolvedValue([
      { id: 'eigen', is_own: true },
      { id: 'geteilt', is_own: false },
    ]);
    loadBoardState.mockImplementation((id: string) =>
      Promise.resolve({ ...board([{ id: 's', name: 'Offen' }], rows), id })
    );
    const keys = async (options?: { ownUnassigned: boolean }) =>
      (await listMyOpenCards(ME, options)).map((c) => `${c.boardId}/${c.title}`);

    expect(await keys()).toEqual(['eigen/Karte 3', 'geteilt/Karte 3']);
    expect(await keys({ ownUnassigned: true })).toEqual([
      'eigen/Karte 0',
      'eigen/Karte 1',
      'eigen/Karte 2',
      'eigen/Karte 3',
      'geteilt/Karte 3',
    ]);
  });

  it('reports left-out boards only to a caller that sets maxBoards', async () => {
    const onBoardError = vi.fn();
    listUserBoards.mockImplementation((_user: string, limit: number) =>
      Promise.resolve(Array.from({ length: limit }, (_, i) => ({ id: `b${i}` })))
    );
    loadBoardState.mockImplementation(() => Promise.resolve(null));

    await listMyOpenCards(ME, { onBoardError });
    expect(onBoardError).not.toHaveBeenCalled();
    expect(loadBoardState).toHaveBeenCalledTimes(12);

    loadBoardState.mockClear();
    await listMyOpenCards(ME, { onBoardError, maxBoards: 20 });
    expect(listUserBoards).toHaveBeenLastCalledWith(ME, 21);
    expect(onBoardError).toHaveBeenCalledOnce();
    expect(loadBoardState).toHaveBeenCalledTimes(20);
  });
});
