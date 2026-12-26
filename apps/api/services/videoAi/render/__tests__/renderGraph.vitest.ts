import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { type VideoAiTimeline } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { ffmpegPath, ffprobePath } from '../../../subtitler/ffmpegWrapper.js';
import {
  buildRenderGraph,
  cropExpression,
  fixedFramingKey,
  mergeContiguousPieces,
  type RenderGraphInput,
} from '../renderGraph.js';

const run = promisify(execFile);
const OUT = { width: 540, height: 960, fps: 30 as const };
const SRC = { path: '/in/a.mp4', width: 1920, height: 1080, hasAudio: true };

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

describe('separate sound file', () => {
  it('takes the sound of each piece from audioPath, as its own trimmed last input', () => {
    const pieces = [
      piece({ segmentIndex: 0, outStart: 0 }),
      piece({ segmentIndex: 0, outStart: 2, sourceStart: 20, sourceEnd: 23 }),
    ];
    const args = buildRenderGraph(
      input(pieces, [], {
        sources: new Map([['c1', { ...SRC, audioPath: '/in/proxy.mp4' }]]),
        overlays: [{ path: '/o.png', x: 0, y: 0, from: 0, to: 1 }],
      })
    );
    const g = graphOf(args);
    // inputs: 0,1 pieces; 2 overlay; 3,4 proxy sound
    expect(args.filter((a) => a === '/in/proxy.mp4')).toHaveLength(2);
    const at = args.indexOf('/in/proxy.mp4');
    expect(args[at - 5]).toBe('-ss');
    expect(args[at - 4]).toBe('10');
    expect(g).toContain('[3:a]');
    expect(g).toContain('[4:a]');
    expect(g).not.toContain('[0:a]');
    expect(g).toContain('[0:v]');
  });
});

/** Evaluates the escaped ffmpeg expressions: numbers, t, overlay_w/h, + - * /, if lt min max ceil. */
function evaluate(expr: string, vars: Record<string, number>): number {
  const src = expr.replace(/\\,/g, ',');
  let pos = 0;
  const peek = () => src[pos];
  const parseExpr = (): number => {
    let v = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = src[pos++];
      const r = parseTerm();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };
  const parseTerm = (): number => {
    let v = parseUnary();
    while (peek() === '*' || peek() === '/') {
      const op = src[pos++];
      const r = parseUnary();
      v = op === '*' ? v * r : v / r;
    }
    return v;
  };
  const parseUnary = (): number => {
    if (peek() === '-') {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  };
  const parsePrimary = (): number => {
    if (peek() === '(') {
      pos++;
      const v = parseExpr();
      pos++;
      return v;
    }
    const m = /^(?:\d+\.?\d*|\.\d+)|^[a-z_]+/.exec(src.slice(pos));
    if (!m) throw new Error(`cannot parse at ${pos}: ${src.slice(pos)}`);
    pos += m[0].length;
    if (/^[\d.]/.test(m[0])) return Number(m[0]);
    if (peek() === '(') {
      pos++;
      const args: number[] = [parseExpr()];
      while (peek() === ',') {
        pos++;
        args.push(parseExpr());
      }
      pos++;
      switch (m[0]) {
        case 'if':
          return args[0] !== 0 ? args[1] : args[2];
        case 'lt':
          return args[0] < args[1] ? 1 : 0;
        case 'min':
          return Math.min(...args);
        case 'max':
          return Math.max(...args);
        case 'ceil':
          return Math.ceil(args[0]);
        default:
          throw new Error(`unknown function ${m[0]}`);
      }
    }
    if (!(m[0] in vars)) throw new Error(`unknown variable ${m[0]}`);
    return vars[m[0]];
  };
  const v = parseExpr();
  if (pos !== src.length) throw new Error(`trailing input at ${pos}: ${src.slice(pos)}`);
  return v;
}

describe('cropExpression (evaluated)', () => {
  const src = { width: 1920, height: 1080 };
  const keys = [
    { t: 5, x: 0.1, y: 0.4, scale: 1 },
    { t: 7, x: 0.9, y: 0.6, scale: 0.5 },
  ];
  const e = cropExpression(keys, { outStart: 5 }, src, OUT);

  /** The visible window in source units, derived from scaled size and overlay offset. */
  function windowAt(t: number, expr = e) {
    const w = evaluate(expr.w, { t });
    const h = evaluate(expr.h, { t });
    const ox = evaluate(expr.x, { t, overlay_w: w, overlay_h: h });
    const oy = evaluate(expr.y, { t, overlay_w: w, overlay_h: h });
    return { w, h, ox, oy };
  }

  it('shows the window the keys describe, within a pixel', () => {
    for (const t of [0, 0.5, 1, 1.5, 2, 3]) {
      const k = Math.min(t, 2) / 2;
      const scale = 1 - 0.5 * k;
      const { w, h, ox, oy } = windowAt(t);
      // Scaled frame is the source blown up so the window is exactly output-high (even rounding).
      expect(Math.abs(h - OUT.height / scale)).toBeLessThanOrEqual(2);
      // Window centre in scaled pixels, clamped so the window stays inside the frame.
      const wantX = Math.min(Math.max((0.1 + 0.8 * k) * w, OUT.width / 2), w - OUT.width / 2);
      const wantY = Math.min(Math.max((0.4 + 0.2 * k) * h, OUT.height / 2), h - OUT.height / 2);
      expect(Math.abs(OUT.width / 2 - ox - wantX)).toBeLessThanOrEqual(1);
      expect(Math.abs(OUT.height / 2 - oy - wantY)).toBeLessThanOrEqual(1);
    }
  });

  it('never lets the window leave the source, even with keys at the edges', () => {
    const edge = cropExpression(
      [
        { t: 0, x: 0, y: 0, scale: 0.3 },
        { t: 2, x: 1, y: 1, scale: 1 },
      ],
      { outStart: 0 },
      src,
      OUT
    );
    for (let t = 0; t <= 2.5; t += 0.1) {
      const { w, h, ox, oy } = windowAt(t, edge);
      expect(ox).toBeLessThanOrEqual(0);
      expect(ox).toBeGreaterThanOrEqual(OUT.width - w);
      expect(oy).toBeLessThanOrEqual(0);
      expect(oy).toBeGreaterThanOrEqual(OUT.height - h);
    }
  });

  it('jumps by the full step where two keys share a time', () => {
    const jump = cropExpression(
      [
        { t: 5, x: 0.2 },
        { t: 6, x: 0.2 },
        { t: 6, x: 0.8 },
        { t: 7, x: 0.8 },
      ],
      { outStart: 5 },
      src,
      OUT
    );
    const before = windowAt(0.999, jump);
    const after = windowAt(1, jump);
    const centre = (r: ReturnType<typeof windowAt>) => OUT.width / 2 - r.ox;
    expect(Math.abs(centre(after) - centre(before) - 0.6 * before.w)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(centre(before) - 0.2 * before.w)).toBeLessThanOrEqual(1);
    expect(Math.abs(centre(after) - 0.8 * after.w)).toBeLessThanOrEqual(1);
  });

  it('escapes every comma for the filtergraph', () => {
    expect(e.x).not.toMatch(/(?<!\\),/);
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
    // links: CSS object-position 25 % = the window's left edge at a quarter of the overflow
    // (1920 - 607.5) * 0.25 = 328, not its centre at a quarter of the width.
    expect(g).toContain('crop=606:1080:328:0');
    // rechts + nah: the editor's 1.15 magnification shrinks the window about the cover window's
    // centre (984 + 304 = 1288): 527 x 939 around it.
    expect(g).toContain('crop=526:938:1024:70');
  });

  it('puts fit on a portrait source for a landscape output', () => {
    const args = buildRenderGraph(
      input([piece({ segmentIndex: 0, outStart: 0 })], [], {
        sources: new Map([
          ['c1', { path: '/in/p.mp4', width: 1080, height: 1920, hasAudio: true }],
        ]),
        output: { width: 1920, height: 1080, fps: 30 },
      })
    );
    expect(graphOf(args)).toContain('boxblur=20');
  });

  it('gives a portrait source on a 4:5 or 1:1 output a cover crop, not fit', () => {
    for (const out of [
      { width: 1080, height: 1350, fps: 30 as const },
      { width: 1080, height: 1080, fps: 30 as const },
    ]) {
      const g = graphOf(
        buildRenderGraph(
          input([piece({ segmentIndex: 0, outStart: 0 })], [], {
            sources: new Map([
              ['c1', { path: '/in/p.mp4', width: 1080, height: 1920, hasAudio: true }],
            ]),
            output: out,
          })
        )
      );
      expect(g).not.toContain('boxblur');
      expect(g).toContain('crop=');
    }
  });

  it('uses silence of the piece length for a source without audio', () => {
    const args = buildRenderGraph(
      input([piece({ segmentIndex: 0, outStart: 0 })], [], {
        sources: new Map([['c1', { ...SRC, hasAudio: false }]]),
      })
    );
    const g = graphOf(args);
    expect(g).toContain('anullsrc=r=48000:cl=stereo:d=2[a0]');
    expect(g).not.toContain('[0:a]');
    expect(g).toContain('[v0][a0]concat=n=1:v=1:a=1[vcat][aout]');
  });

  it('escapes a path with a space, a colon and a quote for both levels', () => {
    const g = graphOf(
      buildRenderGraph(
        input([piece({ segmentIndex: 0, outStart: 0 })], [], { assPath: "/tmp/a b:c'd.ass" })
      )
    );
    // option level: \: and \' ; graph level doubles the backslash in front of each.
    expect(g).toContain("ass=/tmp/a b\\\\:c\\\\\\'d.ass");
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
    // One frame of slack on the input; the graph trims to the exact length.
    expect(args.slice(0, 6)).toEqual(['-ss', '30', '-t', '2.03333', '-i', '/in/a.mp4']);
    expect(args[args.length - 1]).toBe('/out/x.mp4');
  });

  it('adds overlays with an escaped enable window and burns the ass last', () => {
    const args = buildRenderGraph(
      input([piece({ segmentIndex: 0, outStart: 0 })], [], {
        overlays: [{ path: '/o/t.png', x: 40, y: 100, from: 0.5, to: 1.5 }],
        assPath: '/tmp/c.ass',
        fontsDir: '/fonts',
      })
    );
    const g = graphOf(args);
    expect(args).toContain('/o/t.png');
    expect(g).toContain('overlay=40:100:enable=between(t\\,0.5\\,1.5):shortest=1[vo0]');
    expect(g).toMatch(/\[vo0\]ass=\/tmp\/c\.ass:fontsdir=\/fonts\[vout\]$/);
  });
});

describe('mergeContiguousPieces', () => {
  const segs = [{ unitId: 'c1.s1' }, { unitId: 'c1.s2' }, { unitId: 'c1.s3' }];

  it('joins sentences that continue each other in the source', () => {
    const merged = mergeContiguousPieces(
      [
        piece({ segmentIndex: 0, outStart: 0, sourceStart: 10, sourceEnd: 12 }),
        piece({ segmentIndex: 1, outStart: 2, sourceStart: 12, sourceEnd: 15 }),
        piece({ segmentIndex: 2, outStart: 5, sourceStart: 30, sourceEnd: 31 }),
      ],
      segs
    );
    expect(merged.map((p) => [p.outStart, p.sourceStart, p.sourceEnd])).toEqual([
      [0, 10, 15],
      [5, 30, 31],
    ]);
  });

  it('keeps a seam where the framing changes', () => {
    const merged = mergeContiguousPieces(
      [
        piece({ segmentIndex: 0, outStart: 0, sourceStart: 10, sourceEnd: 12 }),
        piece({ segmentIndex: 1, outStart: 2, sourceStart: 12, sourceEnd: 14 }),
      ],
      [{ unitId: 'c1.s1' }, { unitId: 'c1.s2', framing: 'links' }]
    );
    expect(merged).toHaveLength(2);
  });

  it('joins two tracked pieces whatever their labels say: the track draws the picture', () => {
    const track = (t: number) => ({ mode: 'crop' as const, keys: [{ t, x: 0.5 }] });
    const merged = mergeContiguousPieces(
      [
        piece({ segmentIndex: 0, outStart: 0, sourceStart: 10, sourceEnd: 12, crop: track(0) }),
        piece({ segmentIndex: 1, outStart: 2, sourceStart: 12, sourceEnd: 14, crop: track(2) }),
      ],
      [
        { unitId: 'c1.s1', framing: 'links', zoom: 'normal' },
        { unitId: 'c1.s2', framing: 'mitte', zoom: 'nah' },
      ]
    );
    expect(merged).toHaveLength(1);
  });

  it('keeps both crop tracks, with a hard jump where the second piece began', () => {
    const [m] = mergeContiguousPieces(
      [
        piece({
          segmentIndex: 0,
          outStart: 0,
          sourceStart: 10,
          sourceEnd: 12,
          crop: {
            mode: 'crop',
            keys: [
              { t: 0, x: 0.3 },
              { t: 1, x: 0.4 },
            ],
          },
        }),
        piece({
          segmentIndex: 1,
          outStart: 2,
          sourceStart: 12,
          sourceEnd: 14,
          crop: { mode: 'crop', keys: [{ t: 2.5, x: 0.7 }] },
        }),
      ],
      segs
    );
    expect(m.crop?.mode === 'crop' && m.crop.keys).toEqual([
      { t: 0, x: 0.3 },
      { t: 1, x: 0.4 },
      { t: 2, x: 0.4 },
      { t: 2, x: 0.7 },
      { t: 2.5, x: 0.7 },
    ]);
  });

  it('does not join a crop track with fit', () => {
    const merged = mergeContiguousPieces(
      [
        piece({ segmentIndex: 0, outStart: 0, crop: { mode: 'fit', keys: [] } }),
        piece({
          segmentIndex: 1,
          outStart: 2,
          sourceStart: 12,
          sourceEnd: 14,
          crop: { mode: 'crop', keys: [{ t: 2, x: 0.5 }] },
        }),
      ],
      segs
    );
    expect(merged).toHaveLength(2);
  });
});

describe('frame-exact pieces', () => {
  it('cuts picture and sound of a piece to the same whole number of frames', () => {
    // 1.25 s at 30 fps from output 0.4: frames 12..50 → 38 frames = 1.26667 s.
    const g = graphOf(
      buildRenderGraph(
        input([piece({ segmentIndex: 0, outStart: 0.4, sourceStart: 10, sourceEnd: 11.25 })])
      )
    );
    expect(g).toContain('trim=end_frame=38');
    expect(g).toContain('apad,atrim=end=1.26667,');
  });
});

describe('still frame', () => {
  const moving = piece({
    segmentIndex: 0,
    outStart: 3,
    sourceStart: 1,
    sourceEnd: 1 + 1 / 30,
    crop: {
      mode: 'crop',
      keys: [
        { t: 2, x: 0.3 },
        { t: 4, x: 0.7 },
      ],
    },
  });

  it.skipIf(!existsSync(ffmpegPath))(
    'writes one JPEG of the output size with the same crop',
    async () => {
      const dir = await mkdtemp(path.join(tmpdir(), 'render-graph-still-'));
      try {
        const source = path.join(dir, 's.mp4');
        const outputPath = path.join(dir, 'frame.jpg');
        await run(ffmpegPath, [
          '-loglevel',
          'error',
          '-f',
          'lavfi',
          '-i',
          'testsrc2=s=640x360:r=30:d=2',
          '-pix_fmt',
          'yuv420p',
          source,
        ]);
        const args = buildRenderGraph(
          input([moving], [], {
            sources: new Map([['c1', { path: source, width: 640, height: 360, hasAudio: false }]]),
            outputPath,
            still: true,
          })
        );
        expect(args).not.toContain('libx264');
        await run(ffmpegPath, ['-loglevel', 'error', ...args]);
        const probe = await run(ffprobePath, [
          '-v',
          'error',
          '-show_entries',
          'stream=codec_name,width,height',
          '-of',
          'csv=p=0',
          outputPath,
        ]);
        expect(probe.stdout.trim()).toBe('mjpeg,540,960');
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
    60_000
  );
});

describe('overlays that run to the end', () => {
  const pieces = [piece({ segmentIndex: 0, outStart: 0, sourceStart: 0, sourceEnd: 2.49 })];

  it('have no upper bound, earlier ones keep theirs', () => {
    const g = graphOf(
      buildRenderGraph(
        input(pieces, [], {
          overlays: [
            { path: '/logo.png', x: 0, y: 0, from: 1, to: 2.49 },
            { path: '/title.png', x: 0, y: 0, from: 0, to: 1.5 },
          ],
        })
      )
    );
    expect(g).toContain('overlay=0:0:enable=gte(t\\,1):shortest=1[vo0]');
    expect(g).toContain('overlay=0:0:enable=between(t\\,0\\,1.5):shortest=1[vo1]');
  });

  // 3.49 s is 105 frames: ffmpeg judges the last one by a read-ahead frame at 3.5 s.
  it.skipIf(!existsSync(ffmpegPath))(
    'are on the last encoded frame',
    async () => {
      const dir = await mkdtemp(path.join(tmpdir(), 'render-graph-end-'));
      const ff = (args: string[]) =>
        run(ffmpegPath, ['-hide_banner', '-loglevel', 'error', ...args], {
          encoding: 'buffer',
          maxBuffer: 1e8,
        });
      try {
        const source = path.join(dir, 's.mp4');
        const red = path.join(dir, 'red.png');
        const outputPath = path.join(dir, 'out.mp4');
        const lavfi = (spec: string) => ['-f', 'lavfi', '-i', spec];
        await ff([
          ...lavfi('color=c=black:s=320x568:r=30:d=12'),
          ...lavfi('sine=d=12'),
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          source,
        ]);
        await ff([...lavfi('color=c=red:s=40x40'), '-frames:v', '1', red]);
        let outStart = 0;
        const moving = [1, 1, 1, 0.49].map((seconds, i) => {
          const p = piece({
            segmentIndex: 0,
            outStart,
            sourceStart: i * 4,
            sourceEnd: i * 4 + seconds,
            crop: {
              mode: 'crop',
              keys: [
                { t: outStart, x: 0.3 },
                { t: outStart + seconds, x: 0.7 },
              ],
            },
          });
          outStart += seconds;
          return p;
        });
        await ff(
          buildRenderGraph(
            input(moving, [], {
              sources: new Map([['c1', { path: source, width: 320, height: 568, hasAudio: true }]]),
              overlays: [{ path: red, x: 0, y: 0, from: 0, to: outStart }],
              output: { width: 360, height: 640, fps: 30 },
              outputPath,
            })
          )
        );
        const { stdout } = await ff([
          '-i',
          outputPath,
          '-vf',
          'crop=2:2:10:10',
          '-f',
          'rawvideo',
          '-pix_fmt',
          'rgb24',
          '-',
        ]);
        const redChannel = stdout.filter((_, i) => i % 12 === 0);
        expect(redChannel).toHaveLength(105);
        expect(redChannel[104]).toBeGreaterThan(200);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
    60_000
  );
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
      sources: new Map([['c1', { path: source, width, height, hasAudio: true }]]),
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

  it('keeps the video on the timeline clock over many seams', async () => {
    const source = path.join(TESTSET ?? '', 'src', 'lanz-a.mp4');
    const outputPath = path.join(tmpdir(), `render-graph-sync-${process.pid}.mp4`);
    // Twelve pieces of 0.71 s each from separate places: every seam used to add sound.
    const pieces = Array.from({ length: 12 }, (_, i) =>
      piece({
        segmentIndex: 0,
        outStart: i * 0.71,
        sourceStart: 5 + i * 3,
        sourceEnd: 5.71 + i * 3,
      })
    );
    const args = buildRenderGraph({
      ...input(pieces),
      sources: new Map([['c1', { path: source, width: 640, height: 360, hasAudio: true }]]),
      output: { width: 540, height: 960, fps: 30 },
      outputPath,
    });
    try {
      await run(ffmpegPath, ['-hide_banner', '-loglevel', 'error', ...args]);
      const probe = await run(ffprobePath, [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_type,duration',
        '-of',
        'csv=p=0',
        outputPath,
      ]);
      const durations = Object.fromEntries(
        probe.stdout
          .trim()
          .split('\n')
          .map((l) => l.split(','))
          .map(([type, d]) => [type, Number(d)])
      ) as Record<string, number>;
      // Captions and overlays are timed on the timeline (12 × 0.71 s). Every piece used to
      // end on whichever stream was longer, so each seam pushed the speech later.
      // AAC frames are 21 ms, so the audio stream end may differ by that much.
      expect(Math.abs(durations.video - 8.52)).toBeLessThan(0.035);
      expect(Math.abs(durations.audio - 8.52)).toBeLessThan(0.035);
    } finally {
      await rm(outputPath, { force: true });
    }
  }, 120_000);
});

describe('fixedFramingKey', () => {
  const src = { width: 1920, height: 1080 };
  const out = { width: 1080, height: 1920 };

  it('places the cover window like CSS object-position', () => {
    const overflow = 1920 - 607.5;
    const centre = (p: number) => (overflow * p + 607.5 / 2) / 1920;
    expect(fixedFramingKey('links', 'normal', src, out).x).toBeCloseTo(centre(0.25), 5);
    expect(fixedFramingKey('mitte', null, src, out).x).toBeCloseTo(0.5, 5);
    expect(fixedFramingKey('rechts', null, src, out).x).toBeCloseTo(centre(0.75), 5);
  });

  it('magnifies zoom nah by 1.15 about the window centre', () => {
    expect(fixedFramingKey('mitte', 'normal', src, out).scale).toBe(1);
    expect(fixedFramingKey('mitte', 'nah', src, out).scale).toBeCloseTo(1 / 1.15, 5);
  });

  it('scales against the cover height for a source narrower than the output', () => {
    // 1:2 source on 9:16: the cover window is the full width, 0.8889 of the height.
    const key = fixedFramingKey('rechts', 'nah', { width: 500, height: 1000 }, out);
    expect(key.x).toBeCloseTo(0.5, 5); // no horizontal overflow, object-position has no effect
    expect(key.scale).toBeCloseTo(500 / 0.5625 / 1000 / 1.15, 5);
  });
});
