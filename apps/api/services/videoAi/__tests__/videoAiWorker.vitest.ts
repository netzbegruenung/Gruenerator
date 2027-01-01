import { afterEach, describe, expect, it, vi } from 'vitest';

import { FALLBACK_CUT_RATIONALE } from '../fallbackPlan.js';
import { UnreadableClipError } from '../analyzeProject.js';
import {
  type StoredClipAnalysis,
  type StoredVideoAiTheme,
  type StoredVideoAiVersion,
} from '../projectTypes.js';
import {
  ASK_SQL,
  CLAIM_SQL,
  drainVideoAiProjects,
  GENERIC_FAILURE,
  GIVE_UP_SQL,
  handleFailure,
  HEARTBEAT_MS,
  HEARTBEAT_SQL,
  JOB_BUDGET_MS,
  processClaimed,
  RETRY_DELAY_MS,
  STALE_CLAIM_MS,
  type ClaimedProject,
  type VideoAiWorkerDeps,
} from '../videoAiWorker.js';

import { RADWEG_DURATION, radwegWords } from './fixtures.js';

vi.mock('../../../utils/reportBackgroundError.js', () => ({ reportBackgroundError: vi.fn() }));

const ROW: ClaimedProject = {
  id: '00000000-0000-4000-8000-000000000001',
  user_id: 'user-1',
  slug_suffix: 'abc123',
  title: 'Radweg',
  locale: 'de-DE',
  brief: {
    title: 'Radweg',
    topic: 'Radweg Sauerlacher Straße',
    format: '9:16',
    style: 'talking-head-ruhig',
    target: { minSeconds: 30, maxSeconds: 45 },
    person: { name: 'Annika Wolfsteiner', role: 'Stadträtin' },
  },
  inputs: [
    { id: 'c1', mediaId: 'm-1', role: 'footage', title: 'Take 1' },
    { id: 'c2', mediaId: 'm-2', role: 'broll', title: 'Kinder' },
    { id: 'a1', mediaId: 'm-3', role: 'image', title: 'strasse.jpg' },
  ],
  analysis: null,
  themes: null,
  parent_project_id: null,
  current_version: null,
  attempts: 1,
  tree_units: 100,
  tree_day: '2026-11-10',
};

function clip(clipId: string, role: 'footage' | 'broll'): StoredClipAnalysis {
  return {
    clipId,
    role,
    proxyMediaId: `proxy-${clipId}`,
    proxyShareToken: `tok-${clipId}`,
    duration: role === 'footage' ? RADWEG_DURATION : 8,
    width: 1080,
    height: 1920,
    words: role === 'footage' ? radwegWords() : [],
    detectors: {
      sceneCuts: [],
      quality: [],
    },
    cells: [],
  };
}

interface Harness {
  deps: VideoAiWorkerDeps;
  sql: string[];
  finished: () => StoredVideoAiVersion[] | null;
  saved: () => number;
}

function harness(overrides: Partial<VideoAiWorkerDeps> = {}, cancelled = false): Harness {
  const sql: string[] = [];
  let versions: StoredVideoAiVersion[] | null = null;
  let saves = 0;
  const deps: VideoAiWorkerDeps = {
    db: {
      query: async <T>(text: string, params: unknown[] = []): Promise<T[]> => {
        sql.push(text);
        if (text.includes("SET status = 'ready'")) versions = JSON.parse(params[1] as string);
        if (text.includes('SET analysis')) saves++;
        if (cancelled && text.includes('SET status = $2')) return [];
        return [{ id: ROW.id }] as T[];
      },
    },
    analyzeClip: vi.fn(async (_job, input) => clip(input.id, input.role)),
    analyzeAssets: vi.fn(async () => [
      { id: 'a1', kind: 'image' as const, description: 'Enge Straße', durationSeconds: null },
    ]),
    findSpeakers: vi.fn(async () => new Map()),
    decideCut: vi.fn(async () => {
      throw new Error('not set');
    }),
    decideDesign: vi.fn(async () => {
      throw new Error('not set');
    }),
    findHighlights: vi.fn(async () => {
      throw new Error('not set');
    }),
    findThemes: vi.fn(async () => {
      throw new Error('not set');
    }),
    notify: vi.fn(async () => undefined),
    failReel: vi.fn(async () => [{ units: ROW.tree_units, day: '2026-11-10' }]),
    releaseTrees: vi.fn(async () => undefined),
    ...overrides,
  };
  return { deps, sql, finished: () => versions, saved: () => saves };
}

/** Runs the job and returns the hints it stored with the cut. */
const warnings = async (h: Harness, row: ClaimedProject = ROW) => {
  const query = h.deps.db.query;
  let found: string[] = [];
  h.deps.db.query = async <T>(text: string, p: unknown[] = []): Promise<T[]> => {
    if (text.includes("SET status = 'ready'")) found = JSON.parse(p[2] as string) as string[];
    return query<T>(text, p);
  };
  await processClaimed(row, h.deps);
  return found;
};

describe('processClaimed', () => {
  it('analyses every clip once, saving after each, and resumes where it stopped', async () => {
    const h = harness();
    await processClaimed(ROW, h.deps);
    expect(h.deps.analyzeAssets).toHaveBeenCalledTimes(1);
    expect(h.deps.analyzeClip).toHaveBeenCalledTimes(2);
    expect(h.saved()).toBe(3);

    const resumed = harness();
    await processClaimed(
      {
        ...ROW,
        analysis: {
          clips: [clip('c1', 'footage')],
          assets: [{ id: 'a1', kind: 'image', description: null, durationSeconds: null }],
        },
      },
      resumed.deps
    );
    expect(resumed.deps.analyzeAssets).not.toHaveBeenCalled();
    expect(resumed.deps.analyzeClip).toHaveBeenCalledTimes(1);
    expect(vi.mocked(resumed.deps.analyzeClip).mock.calls[0][1].id).toBe('c2');
  });

  it('falls back to the conservative plan when the cut gives up, and still finishes', async () => {
    const h = harness();
    await processClaimed(ROW, h.deps);

    const [version] = h.finished() ?? [];
    expect(version.rationale).toBe(FALLBACK_CUT_RATIONALE);
    expect(version.edl.segments.length).toBeGreaterThan(0);
    expect(version.edl.overlays).toContainEqual(expect.objectContaining({ kind: 'bauchbinde' }));
    expect(h.deps.decideDesign).not.toHaveBeenCalled();
    expect(h.deps.notify).toHaveBeenCalledWith(ROW, 'ready');
  });

  it('keeps the gemma cut when only the design gives up', async () => {
    const h = harness({
      decideCut: vi.fn(async () => ({
        unitIds: ['c1.s5', 'c1.s6'],
        omitted: { 'c1.s1': 'Vorgeplänkel' },
        rationale: 'Kurz und klar.',
        validation: { ok: true as const, timeline: { pieces: [], words: [], duration: 0 } },
      })),
    });
    await processClaimed(ROW, h.deps);
    const [version] = h.finished() ?? [];
    expect(version.edl.segments.map((s) => s.unitId)).toEqual(['c1.s5', 'c1.s6']);
    expect(version.omitted).toEqual({ 'c1.s1': 'Vorgeplänkel' });
    expect(version.rationale).toBe('Kurz und klar.');
  });

  it('stops without a plan once the project was cancelled', async () => {
    const h = harness({}, true);
    const error = await processClaimed(ROW, h.deps).catch((e: unknown) => e);
    await handleFailure(ROW, error, h.deps);
    expect(h.deps.analyzeClip).not.toHaveBeenCalled();
    expect(h.deps.notify).not.toHaveBeenCalled();
    expect(h.deps.failReel).not.toHaveBeenCalled();
  });
});

const THEMES: StoredVideoAiTheme[] = [
  {
    id: 't1',
    title: 'Sicherer Schulweg',
    quote: 'x',
    seconds: 12,
    clipIds: ['c1'],
    matchesBrief: false,
    unitIds: ['c1.s5', 'c1.s6', 'c1.s7'],
  },
  {
    id: 't2',
    title: 'Weihnachtsgruß',
    quote: 'y',
    seconds: 9,
    clipIds: ['c1', 'c2'],
    matchesBrief: false,
    unitIds: ['c1.s16', 'c1.s17', 'c1.s18'],
  },
];

describe('topics', () => {
  it('asks instead of cutting when there are two', async () => {
    const h = harness({ findThemes: vi.fn(async () => THEMES) });
    await processClaimed(ROW, h.deps);
    expect(h.sql.at(-1)).toBe(ASK_SQL);
    expect(h.deps.decideCut).not.toHaveBeenCalled();
    expect(h.deps.notify).toHaveBeenCalledWith(ROW, 'question');
  });

  it('cuts at once with one topic, and when the model cannot tell', async () => {
    const h = harness({ findThemes: vi.fn(async () => THEMES.slice(0, 1)) });
    await processClaimed(ROW, h.deps);
    expect(h.deps.notify).toHaveBeenCalledWith(ROW, 'ready');
  });

  it('shows the cut and the design nothing of the other topic', async () => {
    const h = harness();
    const row = {
      ...ROW,
      analysis: { clips: [clip('c1', 'footage'), clip('c2', 'broll')], assets: [] },
      themes: { list: THEMES, chosen: ['t1'] },
    };
    await processClaimed(row, h.deps);
    expect(h.deps.findThemes).not.toHaveBeenCalled();
    const cut = vi.mocked(h.deps.decideCut).mock.calls[0][0];
    expect([...cut.units.keys()]).toEqual(THEMES[0].unitIds);
    expect(cut.clips.map((c) => c.id)).toEqual(['c1']);
    const [version] = h.finished() ?? [];
    const listed = version.edl.scenes?.flatMap((s) => s.unitIds) ?? [];
    expect(listed.length).toBeGreaterThan(0);
    expect(THEMES[0].unitIds).toEqual(expect.arrayContaining(listed));
  });

  it('leaves out hints about the clips of the other topic', async () => {
    const dark = { ...clip('c2', 'broll') };
    dark.detectors = { sceneCuts: [], quality: [{ flag: 'dunkel', start: 0, end: 8 }] };
    const row = { ...ROW, analysis: { clips: [clip('c1', 'footage'), dark], assets: [] } };
    const hint = '„Kinder“ ist über weite Strecken dunkel.';
    expect(await warnings(harness(), { ...row, themes: { list: THEMES, chosen: ['t1'] } })).toEqual(
      []
    );
    expect(await warnings(harness(), row)).toEqual([hint]);
  });
});

describe('a clip that cannot be used', () => {
  const broken = (error: Error) =>
    vi.fn(async (_job: unknown, input: { id: string; role: 'footage' | 'broll' }) => {
      if (input.id === 'c2') throw error;
      return clip(input.id, input.role);
    });

  it('is left out and named; the rest is cut', async () => {
    const h = harness({ analyzeClip: broken(new UnreadableClipError('Kinder')) });
    expect((await warnings(h))[0]).toBe(
      '„Kinder“ ist nicht dabei. Die Datei lässt sich nicht lesen.'
    );
    expect(h.finished()).toHaveLength(1);
  });

  it('gets its retries on a passing error, with the others already done', async () => {
    const h = harness({ analyzeClip: broken(new Error('GreenPT 502')) });
    await expect(processClaimed(ROW, h.deps)).rejects.toThrow('GreenPT 502');
    expect(h.saved()).toBe(2);

    const last = harness({ analyzeClip: broken(new Error('GreenPT 502')) });
    expect((await warnings(last, { ...ROW, attempts: 3 }))[0]).toContain(
      '„Kinder“ ist nicht dabei.'
    );
  });
});

describe('files added to a finished cut', () => {
  const added: ClaimedProject = {
    ...ROW,
    current_version: 3,
    analysis: {
      clips: [clip('c1', 'footage')],
      assets: [{ id: 'a1', kind: 'image', description: null, durationSeconds: null }],
    },
  };
  const resumed = (h: Harness) => h.sql.some((s) => s.includes('COALESCE($2::jsonb, warnings)'));

  it('are looked at, and the cut stays as it is', async () => {
    const h = harness();
    await processClaimed(added, h.deps);
    expect(vi.mocked(h.deps.analyzeClip).mock.calls.map((c) => c[1].id)).toEqual(['c2']);
    expect(h.deps.analyzeAssets).not.toHaveBeenCalled();
    expect(h.deps.findThemes).not.toHaveBeenCalled();
    expect(h.sql.some((s) => s.includes('versions ='))).toBe(false);
    expect(resumed(h)).toBe(true);
    expect(h.deps.releaseTrees).not.toHaveBeenCalled();
  });

  it('give the trees back when unreadable or when the job gives up, and keep the cut', async () => {
    const broken = harness({
      analyzeClip: vi.fn(async () => {
        throw new UnreadableClipError('Kinder');
      }),
    });
    await processClaimed(added, broken.deps);
    expect(broken.deps.releaseTrees).toHaveBeenCalledTimes(1);

    const h = harness();
    await handleFailure({ ...added, attempts: 3 }, new Error('disk full'), h.deps);
    expect(resumed(h)).toBe(true);
    expect(h.deps.failReel).not.toHaveBeenCalled();
    expect(h.deps.releaseTrees).toHaveBeenCalledTimes(1);
    expect(h.deps.notify).not.toHaveBeenCalled();
  });
});

describe('project name', () => {
  const hook = (): Partial<VideoAiWorkerDeps> => ({
    decideCut: vi.fn(async () => ({
      unitIds: ['c1.s5'],
      omitted: {},
      rationale: '',
      validation: { ok: true as const, timeline: { pieces: [], words: [], duration: 0 } },
    })),
    decideDesign: vi.fn(async () => ({
      edl: {
        version: 1 as const,
        format: '9:16' as const,
        segments: [{ unitId: 'c1.s5' }],
        captions: { enabled: true },
        overlays: [
          {
            kind: 'titel' as const,
            preset: 'hook' as const,
            text: 'Sicher zur Schule',
            atUnit: 'c1.s5',
            durationSeconds: 3,
          },
        ],
      },
      validation: { ok: true as const, timeline: { pieces: [], words: [], duration: 0 } },
    })),
  });

  async function finishParams(overrides: Partial<VideoAiWorkerDeps>) {
    const h = harness(overrides);
    const query = h.deps.db.query;
    let params: unknown[] = [];
    let sql = '';
    h.deps.db.query = async <T>(text: string, p: unknown[] = []): Promise<T[]> => {
      if (text.includes("SET status = 'ready'")) [sql, params] = [text, p];
      return query<T>(text, p);
    };
    await processClaimed(ROW, h.deps);
    return { sql, params };
  }

  it('offers the hook title to replace the file name, and only that', async () => {
    const { sql, params } = await finishParams(hook());
    expect(params.slice(3)).toEqual(['Sicher zur Schule', 'Take 1']);
    expect(sql).toContain('title = $5 AND parent_project_id IS NULL');
  });

  it('keeps the file name without a hook title', async () => {
    const { params } = await finishParams({});
    expect(params[3]).toBeNull();
  });
});

describe('cancelled while running', () => {
  it('lets go of the claim once the old run has stopped', async () => {
    const h = harness({}, true);
    const query = h.deps.db.query;
    const sent: string[] = [];
    h.deps.db.query = async <T>(text: string, p: unknown[] = []): Promise<T[]> => {
      sent.push(text);
      if (text === GIVE_UP_SQL) return [];
      if (text === CLAIM_SQL) return [ROW] as T[];
      return query<T>(text, p);
    };
    await drainVideoAiProjects(h.deps);
    expect(sent.at(-1)).toContain("SET claim_at = NULL\n  WHERE id = $1 AND status = 'cancelled'");
    // The claim stays fresh until then, which is what keeps a retry out.
    expect(HEARTBEAT_SQL).toContain("'cancelled'");
  });
});

describe('handleFailure', () => {
  it('fails at once when nothing is said, gives the trees back and tells the person', async () => {
    const h = harness({
      analyzeClip: vi.fn(async (_job, input) => ({ ...clip(input.id, input.role), words: [] })),
    });
    const error = await processClaimed(ROW, h.deps).catch((e: unknown) => e);
    await handleFailure(ROW, error, h.deps);
    expect(h.deps.releaseTrees).toHaveBeenCalledWith('user-1', 100, '2026-11-10');
    expect(h.deps.notify).toHaveBeenCalledWith(ROW, 'failed');
  });

  it('retries a passing error and gives up after the last attempt', async () => {
    const first = harness();
    await handleFailure(ROW, new Error('GreenPT 502'), first.deps);
    expect(first.sql.at(-1)).toContain('SET claim_at = now() - ');
    expect(first.deps.releaseTrees).not.toHaveBeenCalled();

    const last = harness();
    await handleFailure({ ...ROW, attempts: 3 }, new Error('GreenPT 502'), last.deps);
    expect(last.deps.failReel).toHaveBeenCalledWith(ROW.id, GENERIC_FAILURE);
    expect(last.deps.releaseTrees).toHaveBeenCalledTimes(1);
  });
});

describe('a reel whose upload still stands', () => {
  it('fails without giving anything back, and says nothing when it was already over', async () => {
    const stands = harness({ failReel: vi.fn(async () => []) });
    await handleFailure({ ...ROW, attempts: 3 }, new Error('x'), stands.deps);
    expect(stands.deps.releaseTrees).not.toHaveBeenCalled();
    expect(stands.deps.notify).toHaveBeenCalledWith(expect.anything(), 'failed');

    const over = harness({ failReel: vi.fn(async () => null) });
    await handleFailure({ ...ROW, attempts: 3 }, new Error('x'), over.deps);
    expect(over.deps.notify).not.toHaveBeenCalled();
  });
});

describe('claim', () => {
  interface Query {
    sql: string;
    params: unknown[];
  }

  function recording(overrides: Partial<VideoAiWorkerDeps> = {}) {
    const queries: Query[] = [];
    const deps: VideoAiWorkerDeps = {
      ...harness(overrides).deps,
      db: {
        query: async <T>(sql: string, params: unknown[] = []): Promise<T[]> => {
          queries.push({ sql, params });
          if (sql === GIVE_UP_SQL) return [];
          if (sql === CLAIM_SQL) return [ROW] as T[];
          return [{ id: ROW.id }] as T[];
        },
      },
    };
    return { deps, queries };
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renews the claim while a clip is being analysed and stops afterwards', async () => {
    vi.useFakeTimers();
    const { deps, queries } = recording({
      analyzeClip: vi.fn((_job, input) =>
        // Only the footage clip is slow; 150 s covers two heartbeats.
        input.role === 'footage'
          ? new Promise<StoredClipAnalysis>((resolve) => {
              setTimeout(() => resolve(clip(input.id, input.role)), 150_000);
            })
          : Promise.resolve(clip(input.id, input.role))
      ),
    });
    const run = drainVideoAiProjects(deps);
    await vi.advanceTimersByTimeAsync(150_000);
    await run;
    const beats = () => queries.filter((q) => q.sql === HEARTBEAT_SQL).length;
    expect(beats()).toBe(2);
    expect(queries.find((q) => q.sql === HEARTBEAT_SQL)?.params).toEqual([ROW.id]);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(beats()).toBe(2);
  });

  it('stops renewing a hung job at the budget, so the stale-claim path takes over', async () => {
    vi.useFakeTimers();
    const { deps, queries } = recording({
      analyzeClip: vi.fn(() => new Promise<StoredClipAnalysis>(() => {})),
    });
    void drainVideoAiProjects(deps);
    const beats = () => queries.filter((q) => q.sql === HEARTBEAT_SQL).length;
    await vi.advanceTimersByTimeAsync(JOB_BUDGET_MS - 1);
    // Every full minute before the budget, none at or after it.
    expect(beats()).toBe(JOB_BUDGET_MS / HEARTBEAT_MS - 1);
    await vi.advanceTimersByTimeAsync(JOB_BUDGET_MS);
    expect(beats()).toBe(JOB_BUDGET_MS / HEARTBEAT_MS - 1);
  });

  it('sends no heartbeat while a failed attempt is being released', async () => {
    vi.useFakeTimers();
    const queries: string[] = [];
    const deps: VideoAiWorkerDeps = {
      ...harness({
        analyzeClip: vi.fn(async () => {
          throw new Error('GreenPT 502');
        }),
      }).deps,
      db: {
        query: async <T>(sql: string): Promise<T[]> => {
          queries.push(sql);
          if (sql === GIVE_UP_SQL) return [];
          if (sql === CLAIM_SQL) return [ROW] as T[];
          if (sql.includes('SET claim_at = now() - ')) {
            // A slow release: two heartbeat intervals long.
            await new Promise((resolve) => setTimeout(resolve, 2 * HEARTBEAT_MS + 1));
          }
          return [{ id: ROW.id }] as T[];
        },
      },
    };
    const run = drainVideoAiProjects(deps);
    await vi.advanceTimersByTimeAsync(3 * HEARTBEAT_MS);
    await run;
    const release = queries.findIndex((q) => q.includes('SET claim_at = now() - '));
    expect(release).toBeGreaterThan(0);
    expect(queries.slice(release).filter((q) => q === HEARTBEAT_SQL)).toHaveLength(0);
  });

  it('makes a failed attempt claimable again only after the retry delay', async () => {
    const { deps, queries } = recording();
    await handleFailure({ ...ROW, attempts: 1 }, new Error('provider down'), deps);
    expect(queries.at(-1)?.params).toEqual([ROW.id, String(STALE_CLAIM_MS - RETRY_DELAY_MS)]);
  });
});

describe('highlights mode', () => {
  const HL_ROW: ClaimedProject = {
    ...ROW,
    brief: { ...ROW.brief, mode: 'highlights' },
    inputs: [{ id: 'c1', mediaId: 'm-1', role: 'footage', title: 'Rede' }],
  };

  function highlightsHarness(overrides: Partial<VideoAiWorkerDeps> = {}) {
    let stored: { highlights: { source: string }[]; sql: string } | null = null;
    const h = harness(overrides);
    const query = h.deps.db.query;
    h.deps.db.query = async <T>(text: string, params: unknown[] = []): Promise<T[]> => {
      if (text.includes("SET status = 'ready'") && text.includes('highlights')) {
        stored = { highlights: JSON.parse(params[1] as string), sql: text };
      }
      return query<T>(text, params);
    };
    return { ...h, stored: () => stored };
  }

  it('ends ready with checked proposals and never runs stage A or B', async () => {
    const h = highlightsHarness({
      findHighlights: vi.fn(async () => [
        {
          fromUnit: 'c1.s1',
          toUnit: 'c1.s6',
          titel: 'Radweg',
          grund: 'Klar.',
          score: 0.9,
          bewertung: null,
        },
      ]),
    });
    await processClaimed(HL_ROW, h.deps);

    expect(h.deps.decideCut).not.toHaveBeenCalled();
    expect(h.deps.decideDesign).not.toHaveBeenCalled();
    expect(h.deps.findHighlights).toHaveBeenCalledTimes(1);
    expect(h.stored()?.highlights.length).toBeGreaterThan(0);
    expect(h.stored()?.highlights[0].source).toBe('ki');
    expect(h.stored()?.sql).not.toContain('versions');
    expect(h.deps.notify).toHaveBeenCalledWith(HL_ROW, 'ready');
  });

  it('tops a short KI list up to the profile minimum, without repeating a KI clip', async () => {
    const h = highlightsHarness({
      findHighlights: vi.fn(async () => [
        {
          fromUnit: 'c1.s1',
          toUnit: 'c1.s6',
          titel: 'Radweg',
          grund: 'Klar.',
          score: 0.9,
          bewertung: null,
        },
      ]),
    });
    await processClaimed(HL_ROW, h.deps);

    const list = (h.stored()?.highlights ?? []) as {
      source: string;
      start: number;
      end: number;
    }[];
    const ki = list.filter((x) => x.source === 'ki');
    const extra = list.filter((x) => x.source === 'ohne-ki');
    expect(ki).toHaveLength(1);
    expect(list.length).toBeLessThanOrEqual(2);
    for (const e of extra) {
      const shared = Math.min(e.end, ki[0].end) - Math.max(e.start, ki[0].start);
      const shorter = Math.min(e.end - e.start, ki[0].end - ki[0].start);
      expect(shared / shorter).toBeLessThanOrEqual(0.5);
    }
  });

  it('says the suggestions are ready for a highlights parent, not "Vorschau"', async () => {
    const { defaultDeps } = await import('../videoAiWorker.js');
    const notification = await import('../../notifications/NotificationService.js');
    const create = vi.spyOn(notification, 'createNotification').mockResolvedValue(null as never);
    await defaultDeps().notify(HL_ROW, 'ready');
    await defaultDeps().notify(ROW, 'ready');
    const bodies = create.mock.calls.map((c) => (c[0] as { body: string }).body);
    expect(bodies[0]).toContain('Clip-Vorschläge');
    expect(bodies[0]).not.toContain('Vorschau');
    expect(bodies[1]).toContain('Vorschau');
    create.mockRestore();
  });

  it('falls back to "ohne-ki" proposals when the model returns nothing usable', async () => {
    for (const found of [
      [],
      [{ fromUnit: 'zz', toUnit: 'zz', titel: 'x', grund: 'y', score: 1, bewertung: null }],
    ]) {
      const h = highlightsHarness({ findHighlights: vi.fn(async () => found) });
      await processClaimed(HL_ROW, h.deps);
      expect(h.stored()?.highlights.length).toBeGreaterThan(0);
      expect(h.stored()?.highlights.every((x) => x.source === 'ohne-ki')).toBe(true);
    }
  });

  it('falls back to "ohne-ki" proposals when the model fails, and still ends ready', async () => {
    const h = highlightsHarness({
      findHighlights: vi.fn(async () => {
        throw new Error('Melious 502');
      }),
    });
    await processClaimed(HL_ROW, h.deps);

    expect(h.stored()?.highlights.length).toBeGreaterThan(0);
    expect(h.stored()?.highlights.every((x) => x.source === 'ohne-ki')).toBe(true);
    expect(h.deps.decideCut).not.toHaveBeenCalled();
    expect(h.deps.notify).toHaveBeenCalledWith(HL_ROW, 'ready');
    expect(h.deps.releaseTrees).not.toHaveBeenCalled();
  });
});

describe('give up', () => {
  it('returns the brief, so the failure notification can tell highlights from statement projects', () => {
    expect(GIVE_UP_SQL.replace(/\s+/g, ' ')).toMatch(/^SELECT [^;]*\bbrief\b/);
  });
});

describe('who speaks', () => {
  const row = {
    ...ROW,
    inputs: [
      { id: 'c1', mediaId: 'm-1', role: 'footage' as const, title: 'Eins' },
      { id: 'c2', mediaId: 'm-2', role: 'footage' as const, title: 'Zwei' },
    ],
  };

  it('keeps what two different people say, although the words are the same', async () => {
    const h = harness({
      findSpeakers: vi.fn(
        async () =>
          new Map([
            ['c1', 1],
            ['c2', 2],
          ])
      ),
    });
    await processClaimed(row, h.deps);
    const ids = h.finished()?.[0].edl.segments.map((s) => s.unitId) ?? [];
    expect(ids).toEqual(expect.arrayContaining(['c1.s5', 'c2.s5']));
  });

  it('cuts without the answer, and does not ask about a single clip', async () => {
    const h = harness({
      findSpeakers: vi.fn(async () => {
        throw new Error('down');
      }),
    });
    await processClaimed(row, h.deps);
    const ids = h.finished()?.[0].edl.segments.map((s) => s.unitId) ?? [];
    expect(ids).toContain('c2.s5');
    expect(ids).not.toContain('c1.s5');

    const single = harness();
    await processClaimed(ROW, single.deps);
    expect(single.deps.findSpeakers).not.toHaveBeenCalled();
  });
});
