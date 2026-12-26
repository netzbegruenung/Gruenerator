import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.fn();
vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));

import {
  listProjectRenders,
  queueVideoAiRender,
  toProjectDtoWithRenders,
  type ProjectRow,
} from '../projectRepository.js';

const PROJECT_ID = '00000000-0000-4000-8000-000000000001';
const USER_ID = '00000000-0000-4000-8000-0000000000aa';

const PROJECT: ProjectRow = {
  id: PROJECT_ID,
  user_id: USER_ID,
  slug_suffix: 'abc123',
  title: 'Radweg',
  locale: 'de-DE',
  status: 'ready',
  error: null,
  brief: { title: 'Radweg', topic: 'Radweg', format: '9:16', style: 'talking-head-ruhig' },
  inputs: [],
  warnings: [],
  analysis: null,
  versions: [
    {
      version: 1,
      edl: {
        version: 1,
        format: '9:16',
        segments: [{ unitId: 'c1.s1' }],
        captions: { enabled: true },
        overlays: [],
      },
      summary: 's',
      omitted: {},
      rationale: null,
      createdAt: 'x',
    },
  ],
  current_version: 1,
  handed_off_at: null,
  created_at: new Date('2026-12-09T08:00:00Z'),
} as unknown as ProjectRow;

const RENDER = {
  id: '00000000-0000-4000-8000-0000000000bb',
  version: 1,
  status: 'queued',
  error: null,
  video_share_token: null,
  cover_share_token: null,
  post_texts: null,
  created_at: new Date('2026-12-09T09:00:00Z'),
};

describe('queueVideoAiRender', () => {
  beforeEach(() => query.mockReset());

  it('queues a render of an existing version', async () => {
    query.mockResolvedValueOnce([PROJECT]).mockResolvedValueOnce([RENDER]);
    const result = await queueVideoAiRender(PROJECT_ID, USER_ID, 1);
    expect(result).toEqual({
      ok: true,
      render: {
        id: RENDER.id,
        version: 1,
        status: 'queued',
        error: null,
        videoShareToken: null,
        coverShareToken: null,
        postTexts: null,
        createdAt: '2026-12-09T09:00:00.000Z',
      },
    });
    const insert = String(query.mock.calls[1][0]);
    expect(insert).toContain(
      "ON CONFLICT (project_id, version) WHERE deleted_at IS NULL AND status IN ('queued', 'rendering')"
    );
    expect(query.mock.calls[1][1]).toEqual([PROJECT_ID, USER_ID, 1]);
  });

  it('a double click gets the running render instead of a second one', async () => {
    const running = { ...RENDER, status: 'rendering' };
    // INSERT ... DO NOTHING returns no row, the follow-up SELECT finds the running one.
    query
      .mockResolvedValueOnce([PROJECT])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([running]);
    const result = await queueVideoAiRender(PROJECT_ID, USER_ID, 1);
    expect(result.ok && result.render.id).toBe(RENDER.id);
    expect(result.ok && result.render.status).toBe('rendering');
    expect(String(query.mock.calls[2][0])).toContain('deleted_at IS NULL');
  });

  it('retries the insert once when the conflicting render vanished before the select', async () => {
    query
      .mockResolvedValueOnce([PROJECT])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([RENDER]);
    const result = await queueVideoAiRender(PROJECT_ID, USER_ID, 1);
    expect(result.ok && result.render.id).toBe(RENDER.id);
    expect(query).toHaveBeenCalledTimes(4);
  });

  it('answers 409 instead of throwing when the retry finds nothing either', async () => {
    query.mockResolvedValueOnce([PROJECT]).mockResolvedValue([]);
    expect(await queueVideoAiRender(PROJECT_ID, USER_ID, 1)).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(query).toHaveBeenCalledTimes(5);
  });

  it('answers 404 for a project that is not the own one', async () => {
    query.mockResolvedValueOnce([]);
    expect(await queueVideoAiRender(PROJECT_ID, USER_ID, 1)).toMatchObject({
      ok: false,
      status: 404,
    });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('answers 409 for an unknown version or a project that has none yet', async () => {
    query.mockResolvedValueOnce([PROJECT]);
    expect(await queueVideoAiRender(PROJECT_ID, USER_ID, 7)).toMatchObject({
      ok: false,
      status: 409,
    });
    query.mockResolvedValueOnce([{ ...PROJECT, status: 'cutting', versions: [] }]);
    expect(await queueVideoAiRender(PROJECT_ID, USER_ID, 1)).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(query).toHaveBeenCalledTimes(2);
  });
});

describe('project DTO renders', () => {
  beforeEach(() => query.mockReset());

  it('lists only non-deleted renders, newest first', async () => {
    query.mockResolvedValueOnce([RENDER]);
    await listProjectRenders(PROJECT_ID);
    const sql = String(query.mock.calls[0][0]);
    expect(sql).toContain('deleted_at IS NULL');
    expect(sql).toContain('ORDER BY created_at DESC');
  });

  it('carries the renders on the project DTO', async () => {
    query.mockResolvedValueOnce([
      { ...RENDER, status: 'ready', post_texts: { instagram: 'Text' }, video_share_token: 'tok' },
    ]);
    const dto = await toProjectDtoWithRenders(PROJECT);
    expect(dto.renders).toHaveLength(1);
    expect(dto.renders?.[0]).toMatchObject({
      status: 'ready',
      videoShareToken: 'tok',
      postTexts: { instagram: 'Text' },
    });
  });
});
