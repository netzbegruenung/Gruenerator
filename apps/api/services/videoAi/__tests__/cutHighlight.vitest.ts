import { readFileSync } from 'node:fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type StoredClipAnalysis } from '../projectTypes.js';
import { processClaimed, type ClaimedProject, type VideoAiWorkerDeps } from '../videoAiWorker.js';

import { RADWEG_DURATION, radwegWords } from './fixtures.js';

vi.mock('../../../utils/reportBackgroundError.js', () => ({ reportBackgroundError: vi.fn() }));

const holder = vi.hoisted(() => ({ pg: null as unknown }));
vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => holder.pg,
}));

const release = vi.fn(async () => undefined);
const reserve = vi.fn();
const hasActive = vi.fn(async () => false);

vi.mock('../defaults.js', async (original) => ({
  ...(await original<typeof import('../defaults.js')>()),
  reserveVideoAiTrees: (...args: unknown[]) => reserve(...args),
}));
vi.mock('../../trees/index.js', async (original) => ({
  ...(await original<typeof import('../../trees/index.js')>()),
  getTreeBudget: () => ({ release }),
}));
vi.mock('../projectRepository.js', async (original) => ({
  ...(await original<typeof import('../projectRepository.js')>()),
  hasActiveProject: (...args: unknown[]) => hasActive(...(args as [])),
}));

/** In-memory stand-in for the two tables' rows and the lock: transactions run one at a time. */
interface Row extends Record<string, unknown> {
  id: string;
  user_id: string;
  deleted_at: Date | null;
}
let rows: Map<string, Row>;
let queue: Promise<unknown>;
const sqlLog: string[] = [];

const fakePostgres = {
  async transaction<T>(callback: (client: object) => Promise<T>): Promise<T> {
    // FOR UPDATE on the parent: whoever comes second waits for the first to finish.
    const run = queue.then(async () => {
      const snapshot = new Map([...rows].map(([k, v]) => [k, { ...v }]));
      try {
        return await callback({});
      } catch (error) {
        rows = snapshot;
        throw error;
      }
    });
    queue = run.catch(() => undefined);
    return run;
  },
  async transactionQuery(_client: object, sql: string, params: unknown[]) {
    sqlLog.push(sql);
    if (sql.includes('UPDATE video_ai_projects')) {
      const row = rows.get(params[0] as string);
      if (row) row.highlights = JSON.parse(params[1] as string);
    }
    return [];
  },
  async transactionQueryOne(_client: object, sql: string, params: unknown[]) {
    sqlLog.push(sql);
    if (sql.includes('FOR UPDATE')) {
      const row = rows.get(params[0] as string);
      return row && row.user_id === params[1] && !row.deleted_at ? row : null;
    }
    if (sql.includes('deleted_at IS NOT NULL')) {
      const row = rows.get(params[0] as string);
      if (!row?.deleted_at || row.user_id !== params[2]) return null;
      row.deleted_at = null;
      return row;
    }
    if (sql.includes('parent_project_id = $2')) {
      const row = rows.get(params[0] as string);
      return row && !row.deleted_at ? row : null;
    }
    if (sql.includes('INSERT INTO video_ai_projects')) {
      const id = `00000000-0000-4000-8000-0000000001${String(rows.size).padStart(2, '0')}`;
      rows.set(id, {
        id,
        user_id: params[0] as string,
        slug_suffix: params[1] as string,
        title: params[2] as string,
        locale: params[3] as string,
        brief: JSON.parse(params[4] as string),
        inputs: JSON.parse(params[5] as string),
        analysis: JSON.parse(params[6] as string),
        status: 'cutting',
        parent_project_id: params[7] as string,
        tree_units: params[8] as number,
        tree_day: params[9] as string,
        deleted_at: null,
      });
      return { id };
    }
    return null;
  },
};

holder.pg = fakePostgres;

const { cutHighlight, buildChildMaterial } = await import('../highlights/cutHighlight.js');

const PARENT_ID = '00000000-0000-4000-8000-000000000001';
const USER = 'user-1';

const words = radwegWords();
function footage(): StoredClipAnalysis {
  return {
    clipId: 'c1',
    role: 'footage',
    proxyMediaId: 'proxy-c1',
    proxyShareToken: 'tok-c1',
    duration: RADWEG_DURATION,
    width: 1080,
    height: 1920,
    words,
    detectors: { sceneCuts: [], quality: [] },
    cells: [],
  };
}

async function unitsOf(clip: StoredClipAnalysis) {
  const { clipUnits } = await import('../projectTypes.js');
  return clipUnits(clip);
}

async function seedParent(extra: Record<string, unknown> = {}) {
  const units = await unitsOf(footage());
  const from = units[1];
  const to = units[Math.min(3, units.length - 1)];
  const highlight = {
    id: 'h1',
    fromUnit: from.id,
    toUnit: to.id,
    start: from.start,
    end: to.end,
    titel: 'Der Radweg',
    grund: 'Klare Aussage',
    score: 0.8,
    source: 'ki',
    childProjectId: null,
  };
  rows.set(PARENT_ID, {
    id: PARENT_ID,
    user_id: USER,
    slug_suffix: 'parent1',
    status: 'ready',
    locale: 'de-DE',
    brief: {
      mode: 'highlights',
      title: 'Langes Video',
      format: '9:16',
      style: 'talking-head-ruhig',
    },
    inputs: [
      { id: 'c1', mediaId: 'm-1', role: 'footage', title: 'Langes Video' },
      { id: 'a1', mediaId: 'm-2', role: 'image', title: 'logo.png' },
    ],
    analysis: { clips: [footage()], assets: [] },
    highlights: [highlight],
    deleted_at: null,
    ...extra,
  });
  return { highlight, units, from, to };
}

beforeEach(() => {
  rows = new Map();
  queue = Promise.resolve();
  sqlLog.length = 0;
  release.mockClear();
  reserve.mockReset().mockResolvedValue({ ok: true, day: '2026-12-09' });
  hasActive.mockReset().mockResolvedValue(false);
});

describe('cutHighlight', () => {
  it('creates a statement child with the narrowed analysis and books by range length', async () => {
    const { highlight, from, to } = await seedParent();
    const result = await cutHighlight(USER, PARENT_ID, 'h1');
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const child = rows.get(result.projectId)!;
    expect(child.status).toBe('cutting');
    expect(child.parent_project_id).toBe(PARENT_ID);
    expect(child.title).toBe('Der Radweg');
    expect(child.brief).toEqual({
      title: 'Der Radweg',
      format: '9:16',
      style: 'talking-head-ruhig',
    });
    expect(child.inputs).toEqual([
      { id: 'c1', mediaId: 'm-1', role: 'footage', title: 'Langes Video' },
    ]);
    expect(reserve).toHaveBeenCalledWith(USER, 100);
    expect(child.tree_units).toBe(100);

    const clip = (child.analysis as { clips: StoredClipAnalysis[] }).clips[0];
    expect(clip.proxyShareToken).toBe('tok-c1');
    expect(clip.duration).toBe(RADWEG_DURATION);
    // only words of the range, source times unchanged
    expect(clip.words[0].start).toBe(from.start);
    expect(clip.words[clip.words.length - 1].end).toBe(to.end);
    expect(clip.words.length).toBeLessThan(words.length);
    const inRange = words.filter((w) => w.start >= from.start && w.end <= to.end);
    expect(clip.words).toEqual(inRange);

    const stored = rows.get(PARENT_ID)!.highlights as { id: string; childProjectId: string }[];
    expect(stored.find((h) => h.id === highlight.id)?.childProjectId).toBe(result.projectId);
  });

  it('returns the existing child on the second click without booking again', async () => {
    await seedParent();
    const first = await cutHighlight(USER, PARENT_ID, 'h1');
    const second = await cutHighlight(USER, PARENT_ID, 'h1');
    expect(second).toEqual(first);
    expect(reserve).toHaveBeenCalledTimes(1);
    expect([...rows.values()].filter((r) => r.parent_project_id === PARENT_ID)).toHaveLength(1);
  });

  it('books once for two concurrent clicks', async () => {
    await seedParent();
    const [a, b] = await Promise.all([
      cutHighlight(USER, PARENT_ID, 'h1'),
      cutHighlight(USER, PARENT_ID, 'h1'),
    ]);
    expect(a).toEqual(b);
    expect(reserve).toHaveBeenCalledTimes(1);
    expect([...rows.values()].filter((r) => r.parent_project_id === PARENT_ID)).toHaveLength(1);
  });

  it('locks the parent row inside the transaction', () => {
    const src = readFileSync(new URL('../highlights/cutHighlight.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/deleted_at IS NULL\s+FOR UPDATE/);
  });

  it('refuses a parent in the Papierkorb with 404', async () => {
    await seedParent({ deleted_at: new Date() });
    expect(await cutHighlight(USER, PARENT_ID, 'h1')).toMatchObject({ ok: false, status: 404 });
    expect(reserve).not.toHaveBeenCalled();
  });

  it('404s for a foreign project, an unknown proposal and unreadable stored highlights', async () => {
    await seedParent();
    expect(await cutHighlight('other', PARENT_ID, 'h1')).toMatchObject({ status: 404 });
    expect(await cutHighlight(USER, PARENT_ID, 'nope')).toMatchObject({ status: 404 });
    rows.get(PARENT_ID)!.highlights = [{ id: 'h1' }];
    expect(await cutHighlight(USER, PARENT_ID, 'h1')).toMatchObject({ status: 404 });
  });

  it('is 409 while another KI-Schnitt runs and books nothing', async () => {
    await seedParent();
    hasActive.mockResolvedValue(true);
    expect(await cutHighlight(USER, PARENT_ID, 'h1')).toMatchObject({ ok: false, status: 409 });
    expect(reserve).not.toHaveBeenCalled();
  });

  it('passes a refused booking through and creates nothing', async () => {
    await seedParent();
    reserve.mockResolvedValue({ ok: false, status: 429, error: 'Baumbudget aufgebraucht' });
    expect(await cutHighlight(USER, PARENT_ID, 'h1')).toEqual({
      ok: false,
      status: 429,
      error: 'Baumbudget aufgebraucht',
    });
    expect(rows.size).toBe(1);
  });

  it('gives the trees back when the insert fails', async () => {
    await seedParent();
    const original = fakePostgres.transactionQueryOne;
    fakePostgres.transactionQueryOne = async (c, sql, p) => {
      if (sql.includes('INSERT INTO')) throw new Error('boom');
      return original(c, sql, p);
    };
    await expect(cutHighlight(USER, PARENT_ID, 'h1')).rejects.toThrow('boom');
    fakePostgres.transactionQueryOne = original;
    expect(release).toHaveBeenCalledWith(USER, 100, '2026-12-09');
  });

  it('brings a trashed child back instead of cutting a second one', async () => {
    await seedParent();
    const first = await cutHighlight(USER, PARENT_ID, 'h1');
    if (!first.ok) throw new Error('setup');
    rows.get(first.projectId)!.deleted_at = new Date();
    const again = await cutHighlight(USER, PARENT_ID, 'h1');
    expect(again.ok && again.projectId).toBe(first.projectId);
    expect(rows.get(first.projectId)!.deleted_at).toBeNull();
    expect(reserve).toHaveBeenCalledTimes(1);
  });

  it('cuts again when the child was purged', async () => {
    await seedParent();
    const first = await cutHighlight(USER, PARENT_ID, 'h1');
    if (!first.ok) throw new Error('setup');
    rows.delete(first.projectId);
    const again = await cutHighlight(USER, PARENT_ID, 'h1');
    expect(again.ok && rows.has(again.projectId)).toBe(true);
    expect(reserve).toHaveBeenCalledTimes(2);
  });

  // The child surviving a purged parent (shared proxy shares) is covered by
  // purgeSharedProxy.vitest.ts; here the child must not read the parent row at all.
  it('gives a child that renders on its own: assets resolve through its inputs', async () => {
    await seedParent();
    const row = rows.get(PARENT_ID)!;
    row.inputs = [
      { id: 'c1', mediaId: 'm-1', role: 'footage', title: 'Langes Video' },
      { id: 'c2', mediaId: 'm-9', role: 'broll', title: 'B-Roll' },
      { id: 'a1', mediaId: 'm-2', role: 'image', title: 'logo.png' },
    ];
    row.analysis = {
      clips: [footage()],
      assets: [{ id: 'a1', kind: 'image', description: null, durationSeconds: null }],
    };
    const result = await cutHighlight(USER, PARENT_ID, 'h1');
    if (!result.ok) throw new Error('setup');
    // Parent is gone to the Papierkorb: the child timeline must not need it.
    row.deleted_at = new Date();
    const child = rows.get(result.projectId)!;
    expect((child.inputs as { id: string }[]).map((i) => i.id)).toEqual(['c1', 'a1']);

    const { compileTimeline } = await import('../projectTimeline.js');
    const analysis = child.analysis as { clips: StoredClipAnalysis[] };
    const firstUnit = (await unitsOf(analysis.clips[0]))[0];
    const timeline = compileTimeline(
      child as never,
      child.analysis as never,
      {
        version: 1,
        edl: {
          version: 1,
          format: '9:16',
          segments: [{ unitId: firstUnit.id }],
          captions: { enabled: true, template: 'tanne' },
          overlays: [],
          music: null,
        },
        summary: 'Erster Schnitt',
        omitted: {},
        rationale: null,
        createdAt: '2026-12-09T00:00:00.000Z',
      },
      new Map([['m-2', 'share-logo']])
    );
    expect(timeline.assets).toEqual([
      expect.objectContaining({ id: 'a1', title: 'logo.png', shareToken: 'share-logo' }),
    ]);
    expect(timeline.clips[0].shareToken).toBe('tok-c1');
  });
});

describe('buildChildMaterial', () => {
  it('is null when the range does not exist in the analysis', () => {
    const analysis = { clips: [footage()], assets: [] };
    expect(
      buildChildMaterial({ analysis, inputs: [] }, { fromUnit: 'c1.s99', toUnit: 'c1.s100' })
    ).toBeNull();
    expect(
      buildChildMaterial({ analysis, inputs: [] }, { fromUnit: 'c9.s1', toUnit: 'c9.s2' })
    ).toBeNull();
    expect(
      buildChildMaterial({ analysis: null, inputs: [] }, { fromUnit: 'c1.s1', toUnit: 'c1.s2' })
    ).toBeNull();
  });

  it('rebuilds unit breaks so the child units cover exactly the range words', async () => {
    const { from, to, units } = await seedParent();
    const material = buildChildMaterial(
      { analysis: { clips: [footage()], assets: [] }, inputs: [] },
      { fromUnit: from.id, toUnit: to.id }
    )!;
    const childUnits = await unitsOf(material.analysis.clips[0]);
    const expected = units.slice(units.indexOf(from), units.indexOf(to) + 1);
    expect(childUnits.map((u) => u.text)).toEqual(expected.map((u) => u.text));
    expect(childUnits.map((u) => u.start)).toEqual(expected.map((u) => u.start));
  });
});

describe('stage A on a child project', () => {
  it('skips the analysis and decides the cut over the range units only', async () => {
    const { highlight } = await seedParent();
    const result = await cutHighlight(USER, PARENT_ID, 'h1');
    if (!result.ok) throw new Error('setup');
    const child = rows.get(result.projectId)!;

    const decideCut = vi.fn(async () => {
      throw new Error('fall back');
    });
    const deps = {
      db: { query: async () => [{ id: child.id }] },
      analyzeClip: vi.fn(),
      analyzeAssets: vi.fn(),
      decideCut,
      decideDesign: vi.fn(),
      findHighlights: vi.fn(),
      notify: vi.fn(async () => undefined),
      releaseTrees: vi.fn(async () => undefined),
    } as unknown as VideoAiWorkerDeps;

    await processClaimed(
      {
        id: child.id,
        user_id: USER,
        slug_suffix: child.slug_suffix,
        title: child.title,
        locale: 'de-DE',
        brief: child.brief,
        inputs: child.inputs,
        analysis: child.analysis,
        themes: null,
        parent_project_id: PARENT_ID,
        current_version: null,
        attempts: 1,
        tree_units: 100,
        tree_day: '2026-12-09',
      } as ClaimedProject,
      deps
    );

    expect(deps.analyzeClip).not.toHaveBeenCalled();
    expect(deps.analyzeAssets).not.toHaveBeenCalled();
    expect(deps.findHighlights).not.toHaveBeenCalled();
    expect(decideCut).toHaveBeenCalledTimes(1);
    const input = (
      decideCut.mock.calls[0] as unknown as [{ units: Map<string, { start: number; end: number }> }]
    )[0];
    const times = [...input.units.values()];
    expect(Math.min(...times.map((u) => u.start))).toBeGreaterThanOrEqual(highlight.start);
    expect(Math.max(...times.map((u) => u.end))).toBeLessThanOrEqual(highlight.end);
    expect(deps.notify).toHaveBeenCalledWith(expect.anything(), 'ready');
  });
});
