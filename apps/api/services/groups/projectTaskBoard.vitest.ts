import { describe, expect, it, vi } from 'vitest';

vi.mock('../../database/services/PostgresService.js', () => ({ getPostgresInstance: vi.fn() }));

const db = vi.hoisted(() => ({ query: vi.fn(), queryOne: vi.fn(), exec: vi.fn() }));
const membership = vi.hoisted(() => ({ isArchived: false }));
vi.mock('./groupMembership.js', () => ({
  ARCHIVED_PROJECT_READ_ONLY: 'Archiviert.',
  getPostgresAndCheckMembership: vi.fn(async () => ({
    postgres: db,
    isArchived: membership.isArchived,
  })),
}));

import { boardTypeOfContent, FIELD_IDS, type BoardState } from '../boards/BoardService.js';

import {
  formatProjectTaskBoard,
  loadProjectTaskBoardWithChoices,
  openBoardTasks,
  setProjectTaskBoard,
} from './projectTaskBoard.js';

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

const assignee = (id: string, name: string) => JSON.stringify([{ id, name, avatarRobotId: 1 }]);

function board(rows: Array<Record<string, unknown>>, boardType = 'kanban'): BoardState {
  return {
    id: 'b1',
    title: 'Wahlkampf',
    boardType,
    fields: [
      {
        id: FIELD_IDS.STATUS,
        name: 'Status',
        type: 'singleSelect',
        typeOptions: {
          options: [
            { id: 'status-todo', name: 'To-do' },
            { id: 'status-done', name: 'Erledigt' },
          ],
        },
        order: 0,
      },
    ],
    rows: rows.map((cells, i) => ({ id: `r${i}`, cells, createdBy: ME, createdAt: '' })),
    views: [],
  };
}

describe('openBoardTasks', () => {
  it('keeps open cards of every member, most urgent first, and marks mine', () => {
    const tasks = openBoardTasks(
      board([
        { [FIELD_IDS.TITLE]: 'Ohne Datum', [FIELD_IDS.STATUS]: 'status-todo' },
        {
          [FIELD_IDS.TITLE]: 'Später',
          [FIELD_IDS.STATUS]: 'status-todo',
          [FIELD_IDS.DUE_DATE]: '2026-12-20',
          [FIELD_IDS.ASSIGNEE]: assignee(OTHER, 'Jo'),
        },
        {
          [FIELD_IDS.TITLE]: 'Erledigt',
          [FIELD_IDS.STATUS]: 'status-done',
          [FIELD_IDS.DUE_DATE]: '2026-12-01',
        },
        {
          [FIELD_IDS.TITLE]: 'Überfällig',
          [FIELD_IDS.STATUS]: 'status-todo',
          [FIELD_IDS.DUE_DATE]: '2026-12-02T10:00:00.000Z',
          [FIELD_IDS.ASSIGNEE]: assignee(ME, 'Moritz'),
        },
        { [FIELD_IDS.TITLE]: '  ', [FIELD_IDS.STATUS]: 'status-todo' },
      ]),
      ME
    );

    expect(tasks.map((t) => t.title)).toEqual(['Überfällig', 'Später', 'Ohne Datum']);
    expect(tasks[0]).toMatchObject({
      dueDate: '2026-12-02',
      status: 'To-do',
      assignees: ['Moritz'],
      mine: true,
    });
    expect(tasks[1]).toMatchObject({ assignees: ['Jo'], mine: false });
  });

  it('leaves out archived cards, whatever column they are in', () => {
    const b = board([
      { [FIELD_IDS.TITLE]: 'Archiviert', [FIELD_IDS.STATUS]: 'status-todo' },
      { [FIELD_IDS.TITLE]: 'Offen', [FIELD_IDS.STATUS]: 'status-todo' },
    ]);
    b.rows[0] = { ...b.rows[0]!, archivedAt: '2026-12-01T00:00:00.000Z' };
    expect(openBoardTasks(b, ME).map((t) => t.title)).toEqual(['Offen']);
  });

  it('has no tasks on a whiteboard', () => {
    expect(openBoardTasks(board([{ [FIELD_IDS.TITLE]: 'x' }], 'whiteboard'), ME)).toEqual([]);
  });
});

describe('formatProjectTaskBoard', () => {
  it('is empty without a linked board', () => {
    expect(formatProjectTaskBoard(null)).toBe('');
    expect(formatProjectTaskBoard({ board: null, tasks: [], openCount: 0 })).toBe('');
  });

  it('names the board id, embeds titles and points to boards_tasks', () => {
    const text = formatProjectTaskBoard({
      board: { id: 'b1', title: 'Wahlkampf' },
      tasks: [
        {
          cardId: 'r3',
          title: 'Flyer freigeben',
          dueDate: '2026-12-02',
          status: 'To-do',
          assignees: ['Moritz'],
          mine: true,
        },
      ],
      openCount: 14,
    });
    expect(text).toContain('boardId=b1');
    expect(text).toContain('type="projekt_aufgaben"');
    expect(text).toContain('Board: Wahlkampf');
    expect(text).toContain('Die 1 fälligsten von 14 offenen Karten');
    expect(text).toContain(
      '- Flyer freigeben · fällig 2026-12-02 · To-do · zuständig: Moritz (cardId=r3)'
    );
    expect(text).toContain('`boards_tasks`');
  });
});

describe('boardTypeOfContent', () => {
  it('reads the TEXT column as JSON, as pg returns it', () => {
    expect(boardTypeOfContent('{"board_type":"whiteboard","preview":{}}')).toBe('whiteboard');
    expect(boardTypeOfContent('{"preview":{"columns":[]}}')).toBe('kanban');
  });

  it('accepts an object and falls back to kanban', () => {
    expect(boardTypeOfContent({ board_type: 'whiteboard' })).toBe('whiteboard');
    expect(boardTypeOfContent(null)).toBe('kanban');
    expect(boardTypeOfContent('<p>kein JSON</p>')).toBe('kanban');
  });
});

describe('linkable boards', () => {
  const KANBAN = { id: 'b-kanban', title: 'Wahlkampf', content: '{"preview":{}}' };
  const WHITEBOARD = { id: 'b-white', title: 'Ideen', content: '{"board_type":"whiteboard"}' };

  it('lists shared boards with cards, never a whiteboard', async () => {
    db.queryOne.mockResolvedValueOnce(null);
    db.query.mockResolvedValueOnce([KANBAN, WHITEBOARD]);
    const result = await loadProjectTaskBoardWithChoices('g1', ME);
    expect(result.boards).toEqual([{ id: 'b-kanban', title: 'Wahlkampf' }]);
    expect(result.board).toBeNull();
  });

  it('refuses to link a whiteboard and links a kanban board', async () => {
    db.query.mockResolvedValueOnce([WHITEBOARD]);
    await expect(setProjectTaskBoard('g1', ME, 'b-white')).rejects.toThrow(
      'Nur ein Board mit Karten'
    );
    expect(db.exec).not.toHaveBeenCalled();

    db.query.mockResolvedValueOnce([]);
    await expect(setProjectTaskBoard('g1', ME, 'b-fremd')).rejects.toThrow(
      'nicht in diesem Projekt'
    );

    db.query.mockResolvedValueOnce([KANBAN]);
    await setProjectTaskBoard('g1', ME, 'b-kanban');
    expect(db.exec).toHaveBeenCalledWith(expect.stringContaining('task_board_id'), [
      'b-kanban',
      'g1',
    ]);
  });
});
