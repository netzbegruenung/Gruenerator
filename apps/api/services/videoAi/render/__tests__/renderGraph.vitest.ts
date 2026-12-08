import { execFile } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { type VideoAiTimeline } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { ffmpegPath, ffprobePath } from '../../../subtitler/ffmpegWrapper.js';
import { buildRenderGraph, cropExpression, type RenderGraphInput } from '../renderGraph.js';

const run = promisify(execFile);
const OUT = { width: 540, height: 960, fps: 30 as const };
const SRC = { path: '/in/a.mp4', width: 1920, height: 1080 };

type Piece = VideoAiTimeline['pieces'][number];

function piece(over: Partial<Piece> & Pick<Piece, 'segmentIndex' | 'outStart'>): Piece {
  return {
    unitId: 'c1.s1',
    clipId: 'c1',
    sourceStart: 10,
    sourceEnd: 12,
    outEnd: over.outStart + 2,
    ...over,
  };
}

function input(
  pieces: Piece[],
  segments: { framing?: 'links' | 'mitte' | 'rechts'; zoom?: 'normal' | 'nah' }[] = [],
  extra: Partial<RenderGraphInput> = {}
): RenderGraphInput {
  return {
    timeline: {
      pieces,
      edl: {
        segments: pieces.map((_, i) => ({ unitId: 'c1.s1', ...segments[i] })),
      } as VideoAiTimeline['edl'],
    },
    sources: new Map([['c1', SRC]]),
    overlays: [],
    assPath: null,
    output: OUT,
    outputPath: '/out/x.mp4',
    ...extra,
  };
}

const graphOf = (args: string[]) => args[args.indexOf('-filter_complex') + 1];

describe('cropExpression', () => {
  it('turns two keys with a jump into a stepped, piece-local if/lt chain', () => {
    const e = cropExpression(
      [
        { t: 5, x: 0.2 },
        { t: 6, x: 0.2 },
        { t: 6, x: 0.8 },
        { t: 7, x: 0.8 },
      ],
      { outStart: 5 },
      { width: 1920, height: 1080 },
      OUT
    );
    // Piece-local: 5..7 becomes 0..2; the jump at local 1 switches 0.2 -> 0.8 without a ramp.
    expect(e.x).toContain('if(lt(t\\,1)\\,0.2\\,if(lt(t\\,2)\\,0.8\\,0.8))');
    expect(e.x).not.toContain('(t-1)');
    expect(e.x).not.toMatch(/(?<!\\),/);
  });

  it('interpolates linearly between different keys and holds the ends', () => {
    const e = cropExpression(
      [
        { t: 0, x: 0.2 },
        { t: 2, x: 0.6 },
      ],
      { outStart: 0 },
      { width: 1920, height: 1080 },
      OUT
    );
    expect(e.x).toContain('0.2+(0.4)*(t-0)/2');
  });

  it('turns scale into the height of the scaled frame', () => {
    const e = cropExpression(
      [{ t: 0, x: 0.5, scale: 0.5 }],
      { outStart: 0 },
      { width: 1920, height: 1080 },
      OUT
    );
    expect(e.h).toBe('ceil(960/(0.5)/2)*2');
  });
});

describe('buildRenderGraph', () => {
  it('uses fit with a blurred background', () => {
    const args = buildRenderGraph(
      input([
        piece({ segmentIndex: 0, outStart: 0, crop: { mode: 'fit', keys: [{ t: 0, x: 0.5 }] } }),
      ])
    );
    expect(graphOf(args)).toContain('boxblur=20,eq=brightness=-0.3');
  });

  it('frames a piece without a track from its framing', () => {
    const args = buildRenderGraph(
      input(
        [piece({ segmentIndex: 0, outStart: 0 }), piece({ segmentIndex: 1, outStart: 2 })],
        [{ framing: 'links' }, { framing: 'rechts', zoom: 'nah' }]
      )
    );
    const g = graphOf(args);
    // 1080 high window, 607.5 wide; centre 25 % / 75 % of 1920 px.
    expect(g).toContain('crop=607.5:1080:176.25:0');
    expect(g).toContain('crop=486:864:1197:108');
  });

  it('puts fit on a portrait source for a landscape output', () => {
    const args = buildRenderGraph(
      input([piece({ segmentIndex: 0, outStart: 0 })], [], {
        sources: new Map([['c1', { path: '/in/p.mp4', width: 1080, height: 1920 }]]),
        output: { width: 1920, height: 1080, fps: 30 },
      })
    );
    expect(graphOf(args)).toContain('boxblur=20');
  });

  it('fades every piece audio in 8 ms and out 12 ms before its end', () => {
    const g = graphOf(buildRenderGraph(input([piece({ segmentIndex: 0, outStart: 0 })])));
    expect(g).toContain('afade=t=in:d=0.008,afade=t=out:st=1.988:d=0.012');
  });

  it('concatenates in piece order and writes the output last', () => {
    const args = buildRenderGraph(
      input([
        piece({ segmentIndex: 0, outStart: 0, sourceStart: 30, sourceEnd: 32 }),
        piece({ segmentIndex: 1, outStart: 2, sourceStart: 4, sourceEnd: 5 }),
      ])
    );
    expect(graphOf(args)).toContain('[v0][a0][v1][a1]concat=n=2:v=1:a=1[vcat][aout]');
    expect(args.slice(0, 6)).toEqual(['-ss', '30', '-t', '2', '-i', '/in/a.mp4']);
    expect(args[args.length - 1]).toBe('/out/x.mp4');
  });

  it('adds overlays with an escaped enable window and burns the ass last', () => {
    const args = buildRenderGraph(
      input([piece({ segmentIndex: 0, outStart: 0 })], [], {
        overlays: [{ path: '/o/t.png', x: 40, y: 100, from: 1, to: 3.5 }],
        assPath: '/tmp/c.ass',
        fontsDir: '/fonts',
      })
    );
    const g = graphOf(args);
    expect(args).toContain('/o/t.png');
    expect(g).toContain('overlay=40:100:enable=between(t\\,1\\,3.5):shortest=1[vo0]');
    expect(g).toMatch(/\[vo0\]ass=\/tmp\/c\.ass:fontsdir=\/fonts\[vout\]$/);
  });
});

const TESTSET = process.env.VIDEO_AI_TESTSET_DIR;

describe.skipIf(!TESTSET)('buildRenderGraph with ffmpeg', () => {
  it('renders two pieces to the sum of their durations', async () => {
    const source = path.join(TESTSET ?? '', 'src', 'lanz-a.mp4');
    const probe = await run(ffprobePath, [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height',
      '-of',
      'csv=p=0',
      source,
    ]);
    const [width, height] = probe.stdout.trim().split(',').map(Number);
    const outputPath = path.join(tmpdir(), `render-graph-${process.pid}.mp4`);
    const args = buildRenderGraph({
      ...input(
        [
          piece({
            segmentIndex: 0,
            outStart: 0,
            sourceStart: 5,
            sourceEnd: 7,
            crop: {
              mode: 'crop',
              keys: [
                { t: 0, x: 0.3, scale: 1 },
                { t: 2, x: 0.6, scale: 0.6 },
              ],
            },
          }),
          piece({ segmentIndex: 1, outStart: 2, sourceStart: 20, sourceEnd: 22 }),
        ],
        [{}, { framing: 'links' }]
      ),
      sources: new Map([['c1', { path: source, width, height }]]),
      output: { width: 540, height: 960, fps: 30 },
      outputPath,
    });
    try {
      await run(ffmpegPath, ['-hide_banner', '-loglevel', 'error', ...args]);
      const dur = await run(ffprobePath, [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'csv=p=0',
        outputPath,
      ]);
      expect(Math.abs(Number(dur.stdout.trim()) - 4)).toBeLessThan(0.1);
    } finally {
      await rm(outputPath, { force: true });
    }
  }, 60_000);
});
