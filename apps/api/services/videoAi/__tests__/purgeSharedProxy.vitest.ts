import { beforeEach, describe, expect, it, vi } from 'vitest';

const purgeInternalShare = vi.fn(async () => true);
const query = vi.fn();
const deleteTrashedRow = vi.fn();

vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));
vi.mock('../../sharedMediaService.js', () => ({
  getSharedMediaService: () => ({ purgeInternalShare }),
}));
vi.mock('../../trash/ownedRowTrash.js', async (original) => ({
  ...(await original<typeof import('../../trash/ownedRowTrash.js')>()),
  deleteTrashedRow: (...args: unknown[]) => deleteTrashedRow(...args),
}));

const { purgeVideoAiProject } = await import('../projectRepository.js');

const purged = {
  id: 'p1',
  user_id: 'u1',
  analysis: {
    clips: [
      { clipId: 'c1', proxyShareToken: 'tok-shared' },
      { clipId: 'c2', proxyShareToken: 'tok-own' },
    ],
    assets: [],
  },
};

beforeEach(() => {
  purgeInternalShare.mockClear();
  query.mockReset();
  deleteTrashedRow.mockReset().mockResolvedValue(purged);
});

describe('purgeVideoAiProject proxy shares', () => {
  it('keeps a share that another project row still references, deletes the rest', async () => {
    query.mockImplementation(async (_sql: string, params: string[]) =>
      params[0].includes('tok-shared') ? [{ id: 'child' }] : []
    );
    expect(await purgeVideoAiProject('p1', null)).toBe(true);
    expect(purgeInternalShare).toHaveBeenCalledTimes(1);
    expect(purgeInternalShare).toHaveBeenCalledWith('tok-own', 'u1', ['video-ai-proxy']);
  });

  it('deletes every share when nothing else references them (last project goes)', async () => {
    query.mockResolvedValue([]);
    await purgeVideoAiProject('p1', null);
    expect(purgeInternalShare).toHaveBeenCalledTimes(2);
  });

  it('keeps the file when the reference check cannot be read', async () => {
    query.mockRejectedValue(new Error('db down'));
    expect(await purgeVideoAiProject('p1', null)).toBe(true);
    expect(purgeInternalShare).not.toHaveBeenCalled();
  });

  it('matches by containment on the stored analysis, other rows only after the delete', async () => {
    query.mockResolvedValue([]);
    await purgeVideoAiProject('p1', null);
    expect(query.mock.calls[0][0]).toContain('analysis @> $1::jsonb');
    expect(JSON.parse(query.mock.calls[0][1][0])).toEqual({
      clips: [{ proxyShareToken: 'tok-shared' }],
    });
    expect(deleteTrashedRow.mock.invocationCallOrder[0]).toBeLessThan(
      query.mock.invocationCallOrder[0]
    );
  });
});
