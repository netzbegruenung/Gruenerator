import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.fn<(sql: string, params?: unknown[]) => Promise<unknown[]>>(async () => []);
const purgeInternalShare = vi.fn(async () => true);

vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));
vi.mock('../../sharedMediaService.js', () => ({
  getSharedMediaService: () => ({ purgeInternalShare }),
}));

import {
  renameVideoAiProject,
  requeueVideoAiProject,
  toProjectDto,
  type ProjectRow,
} from '../projectRepository.js';

const ID = '3f1c2a9e-8f5b-4a3e-9d2a-1b2c3d4e5f60';

beforeEach(() => {
  query.mockClear();
});

describe('requeueVideoAiProject', () => {
  it('queues only an own failed or cancelled row that nothing else is working on', async () => {
    const result = await requeueVideoAiProject({
      id: ID,
      userId: 'user',
      treeUnits: 100,
      treeDay: '2026-12-26',
      staleClaimMs: 300_000,
    });
    expect(result).toBeNull();
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain("status IN ('failed', 'cancelled')");
    expect(sql).toContain('user_id = $2');
    expect(sql).toContain('deleted_at IS NULL');
    expect(sql).toContain('NOT EXISTS');
    expect(sql).toContain('claim_at IS NULL OR claim_at <');
    expect(sql).toContain("status = 'queued'");
    expect(sql).toContain('attempts = 0');
    expect(sql).toContain('error = NULL');
    // The saved clips are a checkpoint, and a highlight child's selection.
    expect(sql.match(/analysis = [^,\n]*/g)).toEqual(["analysis = analysis - 'skipped'"]);
    expect(params?.slice(0, 4)).toEqual([ID, 'user', 100, '2026-12-26']);
  });
});

describe('renameVideoAiProject', () => {
  it('writes only the title of an own live row', async () => {
    expect(await renameVideoAiProject(ID, 'user', 'Neu')).toBeNull();
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain('SET title = $3');
    expect(sql).toContain('WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL');
    expect(params).toEqual([ID, 'user', 'Neu']);
  });
});

describe('toProjectDto omitted sentences', () => {
  const words = (texts: string[], from: number) =>
    texts.map((word, i) => ({ word, start: from + i, end: from + i + 0.5 }));
  const row = {
    id: ID,
    slug_suffix: 'abc123',
    title: 'T',
    status: 'ready',
    error: null,
    brief: { title: 'T', format: '9:16', style: 'talking-head-ruhig' },
    inputs: [{ id: 'c1', mediaId: 'm', role: 'footage', title: 'IMG_1.MOV' }],
    warnings: [],
    analysis: {
      clips: [
        {
          clipId: 'c1',
          role: 'footage',
          words: words(['Hallo.', 'Tschüss.'], 4),
          unitBreaks: [0, 1],
        },
      ],
      assets: [],
    },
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
        summary: 'Erster Schnitt',
        omitted: { 'c1.s2': 'durch s1 ersetzt' },
        rationale: 'c1.s1 (s2) trägt die Aussage.',
        createdAt: '2026-12-26T10:00:00.000Z',
      },
    ],
    current_version: 1,
    handed_off_at: null,
    highlights: null,
    parent_project_id: null,
    created_at: new Date('2026-12-26T10:00:00Z'),
  } as unknown as ProjectRow;

  it('names the file and second, and shows no internal ids', () => {
    const dto = toProjectDto(row);
    expect(dto.omitted).toEqual([
      {
        unitId: 'c1.s2',
        text: 'Tschüss.',
        reason: 'durch einen anderen Satz ersetzt',
        clipTitle: 'IMG_1.MOV',
        start: 5,
      },
    ]);
    expect(dto.rationale).toBe('Ein anderer Satz trägt die Aussage.');
  });
});

describe('retryPointless', () => {
  const pointless = (words: { word: string; start: number; end: number }[], clips = ['c1']) =>
    toProjectDto({
      id: ID,
      user_id: 'user',
      slug_suffix: 'abc123',
      title: 'x',
      locale: 'de-DE',
      status: 'failed',
      error: 'x',
      brief: { title: 'x', format: '9:16', style: 'talking-head-ruhig' },
      inputs: ['c1', 'c2'].map((id) => ({ id, mediaId: ID, role: 'footage', title: id })),
      warnings: [],
      analysis: { assets: [], clips: clips.map((clipId) => ({ clipId, words, cells: [] })) },
      versions: [],
      current_version: null,
      handed_off_at: null,
      highlights: null,
      parent_project_id: null,
      themes: null,
      created_at: new Date(0),
    } as unknown as ProjectRow).retryPointless;

  it('is true only once every clip was heard and nobody speaks', () => {
    expect(pointless([], ['c1', 'c2'])).toBe(true);
    expect(pointless([], ['c1'])).toBe(false);
    expect(pointless([{ word: 'Ja', start: 0, end: 1 }], ['c1', 'c2'])).toBe(false);
  });
});
