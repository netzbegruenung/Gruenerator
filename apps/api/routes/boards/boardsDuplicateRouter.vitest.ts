import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Request } from 'express';

const m = vi.hoisted(() => ({
  query: vi.fn(),
  checkBoardAccess: vi.fn(),
  loadBoardState: vi.fn(),
  createBoardDocument: vi.fn(),
  duplicateWhiteboardDoc: vi.fn(),
  removeNewBoardDocument: vi.fn(),
}));

vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => ({ query: m.query }),
}));
vi.mock('../../database/services/DrizzleService.js', () => ({ getDrizzleInstance: vi.fn() }));
vi.mock('../../services/boards/boardAccess.js', () => ({ checkBoardAccess: m.checkBoardAccess }));
vi.mock('../../services/boards/BoardService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadBoardState: m.loadBoardState,
  createBoardDocument: m.createBoardDocument,
  duplicateWhiteboardDoc: m.duplicateWhiteboardDoc,
  removeNewBoardDocument: m.removeNewBoardDocument,
}));

const { boardsContractRouter } = await import('./boardsContractRouter.js');

type Handler = (args: Record<string, unknown>) => Promise<{ status: number; body: unknown }>;
const duplicate = boardsContractRouter.duplicateBoard as unknown as Handler;
const call = () =>
  duplicate({ params: { id: 'src' }, req: { user: { id: 'u1' } } as unknown as Request });

const sqlLog = () => m.query.mock.calls.map((c) => String(c[0]));

describe('duplicateBoard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.checkBoardAccess.mockResolvedValue({ hasAccess: true });
    m.createBoardDocument.mockResolvedValue({ id: 'new', title: 'T (Kopie)' });
    m.duplicateWhiteboardDoc.mockResolvedValue(undefined);
    m.removeNewBoardDocument.mockResolvedValue(undefined);
    m.query.mockImplementation((sql: string) =>
      Promise.resolve(
        sql.startsWith('SELECT description')
          ? [{ description: 'Beschreibung' }]
          : sql.includes('SELECT cd.*')
            ? [{ id: 'new' }]
            : []
      )
    );
  });

  it('copies a whiteboard before the description update', async () => {
    m.loadBoardState.mockResolvedValue({
      title: 'T',
      boardType: 'whiteboard',
      fields: [],
      rows: [],
      views: [],
    });
    const res = await call();
    expect(res.status).toBe(201);
    expect(m.createBoardDocument).toHaveBeenCalledWith('T (Kopie)', 'u1', {
      boardType: 'whiteboard',
      createdVia: 'copy',
    });
    expect(m.duplicateWhiteboardDoc).toHaveBeenCalledWith('src', 'new');
    expect(
      m.duplicateWhiteboardDoc.mock.invocationCallOrder[0] <
        m.query.mock.invocationCallOrder[sqlLog().findIndex((s) => s.startsWith('UPDATE'))]
    ).toBe(true);
  });

  it('removes the new row and answers 500 when the copy throws', async () => {
    m.loadBoardState.mockResolvedValue({
      title: 'T',
      boardType: 'whiteboard',
      fields: [],
      rows: [],
      views: [],
    });
    m.duplicateWhiteboardDoc.mockRejectedValue(new Error('db down'));
    const res = await call();
    expect(res.status).toBe(500);
    expect(m.removeNewBoardDocument).toHaveBeenCalledWith('new');
    expect(sqlLog().some((s) => s.startsWith('UPDATE'))).toBe(false);
  });

  it('leaves kanban duplication on the client-seeded path', async () => {
    m.loadBoardState.mockResolvedValue({
      title: 'T',
      boardType: 'kanban',
      fields: [],
      rows: [],
      views: [],
    });
    const res = await call();
    expect(res.status).toBe(201);
    expect(m.createBoardDocument).toHaveBeenCalledWith('T (Kopie)', 'u1', {
      boardType: 'kanban',
      createdVia: 'copy',
    });
    expect(m.duplicateWhiteboardDoc).not.toHaveBeenCalled();
  });
});
