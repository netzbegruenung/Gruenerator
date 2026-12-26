import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { type VideoAiEdl } from '@gruenerator/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type FaceTrack } from '../../faces/observeFaces.js';
import { type ProjectRow } from '../../projectRepository.js';
import {
  clipUnits,
  type StoredVideoAiAnalysis,
  type StoredVideoAiVersion,
} from '../../projectTypes.js';
import { HEARTBEAT_MS } from '../../videoAiWorker.js';
import { radwegWords, RADWEG_DURATION } from '../../__tests__/fixtures.js';
import { coverFrame } from '../coverFrame.js';
import {
  CLAIM_SQL,
  drainVideoAiRenders,
  GIVE_UP_SQL,
  HEARTBEAT_SQL,
  needsOriginal,
  outputSize,
  RENDER_FAILURE,
  smallestWindowWidth,
  type ClaimedRender,
  type RenderWorkerDeps,
} from '../renderWorker.js';

vi.mock('../../../../utils/reportBackgroundError.js', () => ({ reportBackgroundError: vi.fn() }));

const PROJECT_ID = '3f1c2a9e-8f5b-4a3e-9d2a-1b2c3d4e5f60';
const RENDER: ClaimedRender = {
  id: 'render-1',
  project_id: PROJECT_ID,
  user_id: 'user-1',
  version: 1,
  attempts: 1,
  cover_unit: null,
};

const faces: FaceTrack = {
  version: 1,
  samples: Array.from({ length: Math.ceil(RADWEG_DURATION) }, (_, t) => ({
    t,
    faces: [{ cx: 0.7, cy: 0.4, w: 0.1, h: 0.13, score: 0.9, motion: 0, frontal: true }],
  })),
};

const analysis: StoredVideoAiAnalysis = {
  clips: [
    {
      clipId: 'c1',
      role: 'footage',
      proxyMediaId: 'p',
      proxyShareToken: 'tok-c1',
      duration: RADWEG_DURATION,
      width: 1920,
      height: 1080,
      words: radwegWords(),
      detectors: { sceneCuts: [], quality: [] },
      faces,
      cells: [],
    },
  ],
  assets: [],
};

const edl: VideoAiEdl = {
  version: 1,
  format: '9:16',
  segments: ['c1.s5', 'c1.s6'].map((unitId) => ({
    unitId,
    framing: null,
    zoom: 'normal' as const,
  })),
  captions: { enabled: true, template: 'tanne' },
  overlays: [
    { kind: 'titel', preset: 'hook', text: 'Radweg jetzt', atUnit: 'c1.s5', durationSeconds: 3 },
  ],
  music: null,
};

const version: StoredVideoAiVersion = {
  version: 1,
  edl,
  summary: 'Erster Schnitt',
  omitted: {},
  rationale: null,
  createdAt: '2026-12-08T00:00:00.000Z',
};

const PROJECT = {
  id: PROJECT_ID,
  user_id: 'user-1',
  slug_suffix: 'abc123',
  title: 'Radweg',
  locale: 'de-DE',
  brief: { title: 'Radweg', topic: 'Radweg', format: '9:16', style: 'talking-head-ruhig' },
  inputs: [{ id: 'c1', mediaId: 'm-1', role: 'footage', title: 'Take 1' }],
  analysis,
  versions: [version],
  current_version: 1,
} as unknown as ProjectRow;

interface Harness {
  deps: RenderWorkerDeps;
  sql: { sql: string; params: unknown[] | undefined }[];
  tmpRoot: string;
  calls: Record<string, ReturnType<typeof vi.fn>>;
  /** Project trashed from now on. */
  trash: () => void;
}

async function harness(overrides: Partial<RenderWorkerDeps> = {}): Promise<Harness> {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'render-worker-test-'));
  const sql: Harness['sql'] = [];
  let trashed = false;
  const calls = {
    runFfmpeg: vi.fn(async () => undefined),
    createVideoShare: vi.fn(async () => ({ shareToken: 'video-token' })),
    createImageShare: vi.fn(async () => ({ shareToken: 'cover-token' })),
    notify: vi.fn(async () => undefined),
    deleteShare: vi.fn(async () => undefined),
    postTexts: vi.fn(async () => ({
      instagram: 'i',
      tiktok: 't',
      youtube_shorts: 'y',
      linkedin: 'l',
      bluesky: 'b',
      mastodon: 'm',
    })),
  };
  const deps = {
    db: {
      query: async <T>(text: string, params?: unknown[]) => {
        sql.push({ sql: text, params });
        if (text === CLAIM_SQL) return [RENDER] as T[];
        if (text === GIVE_UP_SQL) return [] as T[];
        return [{ id: RENDER.id }] as T[];
      },
    },
    loadProject: async (_id: string, userId: string) =>
      trashed || userId !== PROJECT.user_id ? null : PROJECT,
    loadMedia: async () => [],
    mediaFile: async () => '/original/m-1.mp4',
    proxyFile: () => '/proxy/c1.mp4',
    probe: async () => ({ width: 1920, height: 1080, hasAudio: true }),
    runFfmpeg: calls.runFfmpeg,
    buildOverlays: async () => ({ overlays: [], broll: [], music: null }),
    composeCover: async () => Buffer.from('jpeg'),
    postTexts: calls.postTexts,
    createVideoShare: calls.createVideoShare,
    createImageShare: calls.createImageShare,
    notify: calls.notify,
    deleteShare: calls.deleteShare,
    tmpRoot,
    ...overrides,
  } as unknown as RenderWorkerDeps;
  return { deps, sql, tmpRoot, calls, trash: () => (trashed = true) };
}

const statuses = (h: Harness) =>
  h.sql
    .filter((q) => q.sql !== CLAIM_SQL && q.sql !== GIVE_UP_SQL)
    .map((q) => /SET status = '(\w+)'/.exec(q.sql)?.[1])
    .filter((s): s is string => s !== undefined);

let roots: string[] = [];
afterEach(async () => {
  vi.useRealTimers();
  for (const r of roots) await fs.rm(r, { recursive: true, force: true });
  roots = [];
});
async function make(overrides: Partial<RenderWorkerDeps> = {}): Promise<Harness> {
  const h = await harness(overrides);
  roots.push(h.tmpRoot);
  return h;
}

describe('drainVideoAiRenders', () => {
  it('renders, creates video and cover, stores tokens and post texts, and notifies', async () => {
    const h = await make();
    expect(await drainVideoAiRenders(h.deps)).toBe(true);

    expect(h.calls.createVideoShare).toHaveBeenCalledTimes(1);
    expect(h.calls.createVideoShare.mock.calls[0][1].title).toBe('KI-Schnitt: Radweg – Version 1');
    expect(h.calls.createImageShare).toHaveBeenCalledTimes(1);
    const ready = h.sql.find((q) => q.sql.includes("SET status = 'ready'"))!;
    expect(ready.params?.slice(1, 3)).toEqual(['video-token', 'cover-token']);
    expect(JSON.parse(ready.params![3] as string).instagram).toBe('i');
    expect(h.calls.notify).toHaveBeenCalledWith(RENDER, PROJECT, 'ready');
    // main render + one cover frame grab
    expect(h.calls.runFfmpeg).toHaveBeenCalledTimes(2);
    expect(h.calls.runFfmpeg.mock.calls[0][2]).toBe(20 * 60 * 1000);
    expect(await fs.readdir(h.tmpRoot)).toEqual([]);
  });

  it('grabs the cover from the sources, without overlays, b-roll or captions', async () => {
    const composeCover = vi.fn(async () => Buffer.from('jpeg'));
    const h = await make({
      composeCover,
      buildOverlays: async () => ({
        overlays: [{ path: '/o/logo.png', x: 0, y: 0, from: 0, to: 1 }],
        broll: [{ path: '/b/broll.mp4', sourceStart: 0, from: 0, to: 1 }],
        music: null,
      }),
    });
    await drainVideoAiRenders(h.deps);
    const args = h.calls.runFfmpeg.mock.calls[1][0] as string[];
    const inputs = args.flatMap((a, i) => (args[i - 1] === '-i' ? [a] : []));
    expect(inputs).toEqual(['/proxy/c1.mp4']);
    const graph = args[args.indexOf('-filter_complex') + 1];
    expect(graph).toContain('crop=');
    expect(graph).not.toContain('ass=');
    expect(args[args.indexOf('-frames:v') + 1]).toBe('1');
    expect(args.at(-1)).toMatch(/frame\.jpg$/);
    expect(composeCover.mock.calls).toHaveLength(1);
  });

  it('saves the texts and the progress while the video is written', async () => {
    const h = await make();
    h.calls.runFfmpeg.mockImplementation(
      async (_args: string[], label: string, _limit: number, onSeconds?: (s: number) => void) => {
        if (label === 'video-ai-render') onSeconds?.(1);
      }
    );
    await drainVideoAiRenders(h.deps);
    const at = (part: string) => h.sql.findIndex((q) => q.sql.includes(part));
    const progress = h.sql[at('SET progress = $2')]?.params?.[1] as number;
    expect(progress).toBeGreaterThan(0);
    expect(progress).toBeLessThan(100);
    expect(at('SET post_texts = $2')).toBeGreaterThan(-1);
    expect(at('SET post_texts = $2')).toBeLessThan(at("SET status = 'ready'"));
  });

  it('takes the cover from the sentence that was chosen, and again when it changes at the end', async () => {
    const base = await make();
    const seconds: string[] = [];
    base.calls.runFfmpeg.mockImplementation(async (args: string[], label: string) => {
      if (label === 'video-ai-render-cover') seconds.push(args.join(' '));
    });
    const h = await make({
      ...base.deps,
      db: {
        query: async <T>(text: string, params?: unknown[]) => {
          if (text.startsWith('SELECT cover_unit')) return [{ cover_unit: 'c1.s6' }] as T[];
          if (text.includes("SET status = 'ready'")) {
            return [{ id: 'render-1', cover_unit: 'c1.s5' }] as T[];
          }
          return base.deps.db.query<T>(text, params);
        },
      },
    });
    await drainVideoAiRenders(h.deps);
    expect(seconds).toHaveLength(2);
    expect(seconds[0]).not.toBe(seconds[1]);
    const replaced = base.sql.find((q) => q.sql.includes('SET cover_share_token = $2'));
    expect(replaced?.params?.slice(2)).toEqual(['c1.s5', 'cover-token']);
    expect(base.calls.notify).toHaveBeenCalledWith(RENDER, PROJECT, 'ready');
  });

  it('is a no-op when nothing is queued', async () => {
    const h = await make({
      db: { query: async () => [] },
    });
    expect(await drainVideoAiRenders(h.deps)).toBe(false);
  });

  it('cancels, creates nothing and cleans up when the project is trashed during ffmpeg', async () => {
    const h = await make();
    h.calls.runFfmpeg.mockImplementation(async () => {
      h.trash();
    });
    await drainVideoAiRenders(h.deps);
    expect(statuses(h)).toEqual(['cancelled']);
    expect(h.calls.createVideoShare).not.toHaveBeenCalled();
    expect(h.calls.createImageShare).not.toHaveBeenCalled();
    expect(h.calls.notify).not.toHaveBeenCalled();
    expect(await fs.readdir(h.tmpRoot)).toEqual([]);
  });

  it('cancels when the project is already trashed before ffmpeg', async () => {
    const h = await make();
    h.trash();
    await drainVideoAiRenders(h.deps);
    expect(statuses(h)).toEqual(['cancelled']);
    expect(h.calls.runFfmpeg).not.toHaveBeenCalled();
  });

  it('fails with a German message when ffmpeg fails, and removes the temp dir', async () => {
    const h = await make();
    h.calls.runFfmpeg.mockRejectedValueOnce(new Error('ffmpeg exited with 1'));
    await drainVideoAiRenders(h.deps);
    const fail = h.sql.find(
      (q) => q.sql !== GIVE_UP_SQL && q.sql.includes("SET status = 'failed'")
    )!;
    expect(fail.params?.[1]).toBe(RENDER_FAILURE);
    expect(h.calls.createVideoShare).not.toHaveBeenCalled();
    expect(h.calls.notify).toHaveBeenCalledWith(RENDER, PROJECT, 'failed');
    expect(await fs.readdir(h.tmpRoot)).toEqual([]);
  });

  it('removes both new shares when the render was cancelled at the very end', async () => {
    const base = await make();
    const h = await make({
      db: {
        query: async <T>(text: string, params?: unknown[]) => {
          if (text.includes("SET status = 'ready'")) return [] as T[];
          return base.deps.db.query<T>(text, params);
        },
      },
    });
    await drainVideoAiRenders(h.deps);
    expect(h.calls.deleteShare).toHaveBeenCalledTimes(2);
    expect(h.calls.deleteShare.mock.calls.map((c) => c[1]).sort()).toEqual([
      'cover-token',
      'video-token',
    ]);
    expect(h.calls.notify).not.toHaveBeenCalled();
  });

  it('turns a timeline that does not compile into a German user error', async () => {
    const broken = {
      ...PROJECT,
      versions: [
        {
          ...version,
          edl: { ...edl, segments: [{ unitId: 'c9.s99', framing: null, zoom: 'normal' as const }] },
        },
      ],
    } as unknown as ProjectRow;
    const h = await make({ loadProject: async () => broken });
    await drainVideoAiRenders(h.deps);
    const fail = h.sql.find(
      (q) => q.sql !== GIVE_UP_SQL && q.sql.includes("SET status = 'failed'")
    );
    expect(String(fail?.params?.[1])).toContain('lässt sich nicht mehr rendern');
    expect(h.calls.runFfmpeg).not.toHaveBeenCalled();
  });

  it('takes the sound of a clip rendered from the original from the working copy', async () => {
    const zoomed = {
      ...PROJECT,
      versions: [
        {
          ...version,
          edl: { ...edl, segments: edl.segments.map((s) => ({ ...s, zoom: 'nah' as const })) },
        },
      ],
    } as unknown as ProjectRow;
    const h = await make({ loadProject: async () => zoomed });
    await drainVideoAiRenders(h.deps);
    const args = h.calls.runFfmpeg.mock.calls[0][0] as string[];
    expect(args).toContain('/original/m-1.mp4');
    const inputs = args.flatMap((a, i) => (args[i - 1] === '-i' ? [a] : []));
    const pieces = inputs.filter((f) => f === '/original/m-1.mp4').length;
    expect(inputs.filter((f) => f === '/proxy/c1.mp4')).toHaveLength(pieces);
    expect(args[args.indexOf('-filter_complex') + 1]).toContain(`[${inputs.length - 1}:a]`);
  });

  it('keeps the working copy for both picture and sound when its window is big enough', async () => {
    const h = await make();
    await drainVideoAiRenders(h.deps);
    const args = h.calls.runFfmpeg.mock.calls[0][0] as string[];
    expect(args).not.toContain('/original/m-1.mp4');
  });

  it('reports a timeout in its own words', async () => {
    const h = await make();
    h.calls.runFfmpeg.mockRejectedValueOnce(
      new Error('ffmpeg video-ai-render took longer than 1200 s and was killed')
    );
    await drainVideoAiRenders(h.deps);
    const fail = h.sql.find(
      (q) => q.sql !== GIVE_UP_SQL && q.sql.includes("SET status = 'failed'")
    )!;
    expect(String(fail.params?.[1])).toContain('zu lange gedauert');
  });

  it('refuses a cut over 180 seconds', async () => {
    // Words stretched 4x: the whole clip runs about 270 s.
    const words = radwegWords().map((w) => ({ ...w, start: w.start * 4, end: w.end * 4 }));
    const clip = { ...analysis.clips[0], duration: RADWEG_DURATION * 4, words };
    const long = {
      ...PROJECT,
      analysis: { ...analysis, clips: [clip] },
      versions: [
        {
          ...version,
          edl: {
            ...edl,
            segments: clipUnits(clip).map((u) => ({
              unitId: u.id,
              framing: null,
              zoom: 'normal' as const,
            })),
          },
        },
      ],
    } as ProjectRow;
    const h = await make({ loadProject: async () => long });
    await drainVideoAiRenders(h.deps);
    const fail = h.sql.find(
      (q) => q.sql !== GIVE_UP_SQL && q.sql.includes("SET status = 'failed'")
    );
    expect(String(fail?.params?.[1])).toContain('180 Sekunden');
    expect(h.calls.runFfmpeg).not.toHaveBeenCalled();
  });

  it('renews the claim while ffmpeg runs', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const h = await make();
    let release: () => void = () => undefined;
    let started: () => void = () => undefined;
    const running = new Promise<void>((resolve) => (started = resolve));
    h.calls.runFfmpeg.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
          started();
        })
    );
    const done = drainVideoAiRenders(h.deps);
    await running;
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS * 2 + 10);
    expect(h.sql.filter((q) => q.sql === HEARTBEAT_SQL).length).toBe(2);
    release();
    await done;
    const beats = h.sql.filter((q) => q.sql === HEARTBEAT_SQL).length;
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS * 3);
    expect(h.sql.filter((q) => q.sql === HEARTBEAT_SQL).length).toBe(beats);
  });
});

describe('queue SQL', () => {
  it('claims with SKIP LOCKED, stale-claim recovery and an attempts cap', () => {
    expect(CLAIM_SQL).toContain('FOR UPDATE SKIP LOCKED');
    expect(CLAIM_SQL).toContain('claim_at < now()');
    expect(CLAIM_SQL).toContain('attempts < $1');
    // The full active-row predicate, as in the partial index uq_video_ai_renders_active.
    expect(CLAIM_SQL.replace(/\s+/g, ' ')).toContain(
      "WHERE status IN ('queued', 'rendering') AND deleted_at IS NULL"
    );
  });
});

describe('coverFrame at cut edges', () => {
  const face = (w: number) => ({
    cx: 0.5,
    cy: 0.5,
    w,
    h: w,
    score: 1,
    motion: 0,
    frontal: true,
  });
  const clips = (samples: { t: number; w: number }[]) => ({
    clips: [
      {
        ...analysis.clips[0],
        faces: {
          version: 1 as const,
          samples: samples.map((s) => ({ t: s.t, faces: [face(s.w)] })),
        },
      },
    ],
  });
  const pieces = [{ clipId: 'c1', sourceStart: 0, sourceEnd: 4, outStart: 0, outEnd: 4 }] as never;

  it('prefers a smaller face away from the cut over a larger one at it', () => {
    const analysisAtEdge = clips([
      { t: 0.1, w: 0.4 },
      { t: 2, w: 0.2 },
      { t: 3.9, w: 0.5 },
    ]);
    expect(coverFrame(analysisAtEdge, { pieces, duration: 4 })).toBeCloseTo(2, 5);
  });

  it('takes a face at the cut when there is no other', () => {
    expect(coverFrame(clips([{ t: 0.1, w: 0.4 }]), { pieces, duration: 4 })).toBeCloseTo(0.1, 5);
  });
});

describe('helpers', () => {
  it('maps the formats to 1080 px on the short side', () => {
    expect(outputSize('9:16')).toMatchObject({ width: 1080, height: 1920 });
    expect(outputSize('16:9')).toMatchObject({ width: 1920, height: 1080 });
    expect(outputSize('4:5')).toMatchObject({ width: 1080, height: 1350 });
    expect(outputSize('1:1')).toMatchObject({ width: 1080, height: 1080 });
  });

  it('wants the original only when the window is under half the output width', () => {
    const out = { width: 1080, height: 1920 };
    const piece = (scale: number) =>
      ({
        segmentIndex: 0,
        crop: { mode: 'crop' as const, keys: [{ t: 0, x: 0.5, scale }] },
      }) as never;
    // 1920x1080 source, full height window = 607 px wide
    const full = smallestWindowWidth(
      [piece(1)],
      { segments: [] },
      { width: 1920, height: 1080 },
      out
    );
    expect(full).toBeCloseTo(607.5, 0);
    expect(needsOriginal(full, out.width)).toBe(false);
    // zoomed to 0.8 -> 486 px < 540
    const zoom = smallestWindowWidth(
      [piece(0.8)],
      { segments: [] },
      { width: 1920, height: 1080 },
      out
    );
    expect(needsOriginal(zoom, out.width)).toBe(true);
    // the smallest piece decides
    const both = smallestWindowWidth(
      [piece(1), piece(0.8)],
      { segments: [] },
      { width: 1920, height: 1080 },
      out
    );
    expect(both).toBeCloseTo(zoom!, 5);
    expect(needsOriginal(null, out.width)).toBe(false);
  });

  it('picks the cover at the largest frontal face, else the middle of the first piece', () => {
    const pieces = [
      { clipId: 'c1', sourceStart: 0, sourceEnd: 4, outStart: 0, outEnd: 4 },
      { clipId: 'c1', sourceStart: 10, sourceEnd: 14, outStart: 4, outEnd: 8 },
    ] as never;
    const track = (big: number): { clips: StoredVideoAiAnalysis['clips'] } => ({
      clips: [
        {
          ...analysis.clips[0],
          faces: {
            version: 1,
            samples: [
              {
                t: 1,
                faces: [{ cx: 0.5, cy: 0.5, w: 0.1, h: 0.1, score: 1, motion: 0, frontal: true }],
              },
              {
                t: 11,
                faces: [{ cx: 0.5, cy: 0.5, w: big, h: big, score: 1, motion: 0, frontal: true }],
              },
              {
                t: 12,
                faces: [{ cx: 0.5, cy: 0.5, w: 0.9, h: 0.9, score: 1, motion: 0, frontal: false }],
              },
            ],
          },
        },
      ],
    });
    expect(coverFrame(track(0.3), { pieces, duration: 8 })).toBeCloseTo(5, 5);
    expect(
      coverFrame({ clips: [{ ...analysis.clips[0], faces: null }] }, { pieces, duration: 8 })
    ).toBe(2);
  });
});
