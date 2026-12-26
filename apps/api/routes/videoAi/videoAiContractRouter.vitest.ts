import { beforeEach, describe, expect, it, vi } from 'vitest';

const repository = vi.hoisted(() => ({
  hasActiveProject: vi.fn(async () => false),
  insertVideoAiProject: vi.fn(async () => ({ id: 'new', slugSuffix: 'abc123' })),
  loadOwnMedia: vi.fn(),
  loadOwnProjectRow: vi.fn(),
  requeueVideoAiProject: vi.fn(),
  renameVideoAiProject: vi.fn(),
  toProjectDtoWithRenders: vi.fn(async (row: { id: string }) => ({ id: row.id })),
}));
const reserve = vi.hoisted(() => vi.fn(async () => ({ ok: true, day: '2026-12-26' })));
const release = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock('../../services/videoAi/projectRepository.js', async (original) => ({
  ...(await original<object>()),
  ...repository,
}));
const isRetryPaid = vi.hoisted(() => vi.fn(async () => false));

vi.mock('../../services/videoAi/uploadPrice.js', async (original) => ({
  ...(await original<object>()),
  isRetryPaid,
}));
vi.mock('../../services/videoAi/defaults.js', async (original) => ({
  ...(await original<object>()),
  reserveVideoAiTrees: reserve,
}));
vi.mock('../../services/trees/index.js', async (original) => ({
  ...(await original<object>()),
  getTreeBudget: () => ({ release }),
}));

import { videoAiContractRouter } from './videoAiContractRouter.js';

const ID = '3f1c2a9e-8f5b-4a3e-9d2a-1b2c3d4e5f60';
const MEDIA = '4f1c2a9e-8f5b-4a3e-9d2a-1b2c3d4e5f60';
const req = { user: { id: 'user' }, headers: {} };

type Answer = { status: number; body: { error?: string; id?: string } };
const call = (name: 'create' | 'retry' | 'rename', args: object): Promise<Answer> =>
  (videoAiContractRouter[name] as unknown as (a: object) => Promise<Answer>)({ req, ...args });

const inputs = [{ id: 'c1', mediaId: MEDIA, role: 'footage', title: 'a.mov' }];
const project = (extra: object = {}) => ({
  id: ID,
  status: 'failed',
  brief: { title: 'a', format: '9:16', style: 'talking-head-dynamisch' },
  inputs,
  analysis: null,
  parent_project_id: null,
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  repository.loadOwnProjectRow.mockResolvedValue(project());
  repository.loadOwnMedia.mockResolvedValue([
    { id: MEDIA, media_type: 'video', title: 'a.mov', duration: 600, status: 'ready' },
  ]);
  repository.requeueVideoAiProject.mockImplementation(async () => project({ status: 'queued' }));
});

describe('retry', () => {
  const retry = () => call('retry', { params: { id: ID } });

  it('books the trees anew and queues the project', async () => {
    expect((await retry()).status).toBe(202);
    expect(reserve).toHaveBeenCalledWith('user', 500);
    expect(repository.requeueVideoAiProject).toHaveBeenCalledWith(
      expect.objectContaining({ id: ID, treeUnits: 500, treeDay: '2026-12-26' })
    );
  });

  it('books nothing while the price of the upload still counts', async () => {
    isRetryPaid.mockResolvedValueOnce(true);
    expect((await retry()).status).toBe(202);
    expect(reserve).not.toHaveBeenCalled();
    expect(repository.requeueVideoAiProject).toHaveBeenCalledWith(
      expect.objectContaining({ id: ID, treeUnits: null, treeDay: null })
    );
  });

  it('prices a highlights parent like its search', async () => {
    repository.loadOwnProjectRow.mockResolvedValue(
      project({ brief: { ...project().brief, mode: 'highlights' }, status: 'cancelled' })
    );
    expect((await retry()).status).toBe(202);
    expect(reserve).toHaveBeenCalledWith('user', 100);
  });

  it('prices a highlight child by its own range, without the source video', async () => {
    repository.loadOwnProjectRow.mockResolvedValue(
      project({
        parent_project_id: MEDIA,
        analysis: {
          clips: [
            {
              clipId: 'c1',
              words: [
                { word: 'a', start: 100, end: 101 },
                { word: 'b', start: 399, end: 400 },
              ],
            },
          ],
          assets: [],
        },
      })
    );
    repository.loadOwnMedia.mockResolvedValue([]);
    expect((await retry()).status).toBe(202);
    expect(reserve).toHaveBeenCalledWith('user', 250);
  });

  it('refuses a project that is not failed or cancelled, without booking', async () => {
    repository.loadOwnProjectRow.mockResolvedValue(project({ status: 'ready' }));
    expect((await retry()).status).toBe(409);
    expect(reserve).not.toHaveBeenCalled();
  });

  it('refuses while another KI-Schnitt runs', async () => {
    repository.hasActiveProject.mockResolvedValueOnce(true);
    expect((await retry()).status).toBe(409);
    expect(reserve).not.toHaveBeenCalled();
  });

  it('refuses when a file is gone', async () => {
    repository.loadOwnMedia.mockResolvedValue([]);
    expect((await retry()).status).toBe(409);
    expect(reserve).not.toHaveBeenCalled();
  });

  it('gives the trees back when the row could not be queued', async () => {
    repository.requeueVideoAiProject.mockResolvedValue(null);
    expect((await retry()).status).toBe(409);
    expect(release).toHaveBeenCalledWith('user', 500, '2026-12-26');
  });

  it('gives the trees back when the update throws', async () => {
    repository.requeueVideoAiProject.mockRejectedValue(new Error('db'));
    await expect(retry()).rejects.toThrow('db');
    expect(release).toHaveBeenCalledWith('user', 500, '2026-12-26');
  });

  it('answers 404 for a project that is not the person’s', async () => {
    repository.loadOwnProjectRow.mockResolvedValue(null);
    expect((await retry()).status).toBe(404);
  });
});

describe('rename', () => {
  it('returns the renamed project, or 404', async () => {
    repository.renameVideoAiProject.mockResolvedValueOnce(project({ title: 'Neu' }));
    const args = { params: { id: ID }, body: { title: 'Neu' } };
    expect(await call('rename', args)).toEqual({ status: 200, body: { id: ID } });
    repository.renameVideoAiProject.mockResolvedValueOnce(null);
    expect((await call('rename', args)).status).toBe(404);
  });
});

describe('create', () => {
  it('stores the names to spell right in the brief', async () => {
    const body = { inputs: [{ mediaId: MEDIA, role: 'footage' }], keyterms: ['Wolfsteiner'] };
    expect((await call('create', { body })).status).toBe(202);
    expect(repository.insertVideoAiProject).toHaveBeenCalledWith(
      expect.objectContaining({
        brief: expect.objectContaining({ keyterms: ['Wolfsteiner'] }),
      })
    );
  });
});
