import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ECO_ROUTE } from '../../services/ai/tierRoutes.js';

import type { Request } from 'express';

const m = vi.hoisted(() => ({ aiText: vi.fn(), createBoardDocument: vi.fn() }));

vi.mock('../../services/ai/generate.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  aiText: m.aiText,
}));
vi.mock('../../database/services/DrizzleService.js', () => ({ getDrizzleInstance: vi.fn() }));
vi.mock('../../services/boards/BoardService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createBoardDocument: m.createBoardDocument,
}));

const { boardsContractRouter } = await import('./boardsContractRouter.js');

type Handler = (args: Record<string, unknown>) => Promise<{ status: number; body: unknown }>;
const generate = boardsContractRouter.generateBoard as unknown as Handler;
const call = (description: string) =>
  generate({ body: { description }, req: { user: { id: 'u1' } } as unknown as Request });

describe('generateBoard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.aiText.mockResolvedValue(null);
    m.createBoardDocument.mockResolvedValue({ id: 'new', title: 'Neues Board' });
  });

  it('leaves a typed description on the lane of the table', async () => {
    expect((await call('Ein Board für unser Sommerfest')).status).toBe(201);
    expect(m.aiText.mock.calls[0][0]).toMatchObject({ lane: 'board_generation' });
    expect(m.aiText.mock.calls[0][0]).not.toHaveProperty('pinned');
  });

  it('reads the text of a meeting on the eco route', async () => {
    await call('Jonas kümmert sich um den Raum. '.repeat(100));
    expect(m.aiText.mock.calls[0][0]).toMatchObject({ pinned: ECO_ROUTE });
  });
});
