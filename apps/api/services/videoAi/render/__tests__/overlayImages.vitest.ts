import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { type VideoAiTimeline } from '@gruenerator/contracts';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ffmpegPath } from '../../../subtitler/ffmpegWrapper.js';
import { brandFontsPresent } from '../captionsAss.js';
import {
  assetBox,
  boxFor,
  buildOverlayImages,
  defaultLogoPaths,
  logoBox,
  titleBox,
} from '../overlayImages.js';
import { fitFontSize } from '../titleLines.js';
import { buildRenderGraph, type RenderGraphInput } from '../renderGraph.js';

const run = promisify(execFile);
const OUT = { width: 1080, height: 1920 };
type Overlay = VideoAiTimeline['edl']['overlays'][number];
type Piece = VideoAiTimeline['pieces'][number];
type Tl = Pick<VideoAiTimeline, 'pieces' | 'edl' | 'duration' | 'locale' | 'person' | 'assets'>;

const face = (over: Partial<NonNullable<Piece['faceBox']>> = {}) => ({
  x: 0.4,
  y: 0.1,
  w: 0.2,
  h: 0.25,
  ...over,
});

function timeline(overlays: Overlay[], extra: Partial<Tl> = {}, faceBox?: Piece['faceBox']): Tl {
  return {
    duration: 10,
    locale: 'de-DE',
    person: { name: 'Anna Beispiel', role: 'Sprecherin' },
    assets: [
      { id: 'img1', kind: 'image', title: 'Bild', shareToken: 't', durationSeconds: null },
      { id: 'mus1', kind: 'audio', title: 'Musik', shareToken: 't', durationSeconds: 30 },
    ],
    pieces: [
      {
        segmentIndex: 0,
        unitId: 'c1.s1',
        clipId: 'c1',
        sourceStart: 0,
        sourceEnd: 5,
        outStart: 0,
        outEnd: 5,
        ...(faceBox ? { faceBox } : {}),
      },
      {
        segmentIndex: 1,
        unitId: 'c1.s2',
        clipId: 'c1',
        sourceStart: 5,
        sourceEnd: 10,
        outStart: 5,
        outEnd: 10,
      },
    ],
    edl: {
      segments: [],
      overlays,
      captions: { enabled: false },
    } as unknown as VideoAiTimeline['edl'],
    ...extra,
  };
}

let dir: string;
let imgFile: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'overlay-images-'));
  imgFile = path.join(dir, 'asset.png');
  await sharp({ create: { width: 400, height: 200, channels: 3, background: '#ff0000' } })
    .png()
    .toFile(imgFile);
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

const opts = () => ({
  assetPaths: new Map([['img1', imgFile]]),
  fontsAvailable: brandFontsPresent(),
  tmpDir: dir,
});

const meta = (file: string) => sharp(file).metadata();

describe('geometry', () => {
  it('text boxes are the editor shares of the canvas', () => {
    expect(boxFor('hook', OUT)).toEqual({ left: 108, top: 230, width: 864, height: 288 });
    expect(boxFor('statement', OUT)).toEqual({ left: 108, top: 691, width: 864, height: 230 });
    expect(boxFor('name', OUT).top).toBe(960);
  });

  describe('title and faces', () => {
    const top = (...args: Parameters<typeof titleBox>) => titleBox(...args).top;
    const above = (share: number, height: number) => Math.round(1920 * (share - 0.02) - height);

    it('stays in its place while it covers no face', () => {
      expect(top('hook', OUT, [], false)).toBe(230);
      expect(top('hook', OUT, [face({ y: 0.4, h: 0.2 })], false)).toBe(230);
      expect(top('statement', OUT, [face({ y: 0.1, h: 0.2 })], false)).toBe(691);
    });

    it('goes just above the captions when its place covers the face', () => {
      expect(top('hook', OUT, [face({ y: 0.1, h: 0.2 })], false)).toBe(above(0.62, 288));
      // Someone further away, as measured on a real clip (#7064).
      expect(top('statement', OUT, [face({ y: 0.35, h: 0.106 })], false)).toBe(above(0.62, 230));
    });

    it('goes up when the place above the captions is taken as well', () => {
      expect(top('statement', OUT, [face({ y: 0.35, h: 0.2 })], false)).toBe(230);
      expect(top('statement', OUT, [face({ y: 0.35, h: 0.106 })], true)).toBe(230);
    });

    it('sits above a running lower third', () => {
      expect(top('hook', OUT, [face({ y: 0.1, h: 0.2 })], true)).toBe(above(0.5, 288));
    });

    it('minds every face it runs over', () => {
      const faces = [face({ y: 0.35, h: 0.106 }), face({ y: 0.5, h: 0.1 })];
      expect(top('statement', OUT, faces, false)).toBe(230);
    });
  });

  it('images go to the side without the face', () => {
    const margin = Math.round(1080 * 0.05);
    expect(assetBox('sticker', OUT, face({ x: 0.6, w: 0.3 })).left).toBe(margin);
    const left = assetBox('sticker', OUT, face({ x: 0.1, w: 0.2 }));
    expect(left.left).toBe(1080 - left.width - margin);
    const pip = assetBox('bild-im-bild', OUT, face({ x: 0.1, w: 0.2 }));
    expect(pip.width).toBeLessThanOrEqual(Math.round(1080 * 0.48));
    expect(pip.left).toBe(1080 - pip.width - margin);
    expect(assetBox('vollbild', OUT, face())).toEqual({
      left: 0,
      top: 0,
      width: 1080,
      height: 1920,
    });
  });

  it('logo: one box, top right, clear of the hook title', () => {
    expect(logoBox(OUT, null)).toEqual({ left: 756, top: 96, width: 259, height: 130 });
    expect(logoBox(OUT, face({ x: 0.1 })).left).toBe(756);
    expect(logoBox(OUT, face({ x: 0.6 })).left).toBe(65);
  });

  it('fits the font size into the box like the editor', () => {
    const box = boxFor('hook', OUT);
    expect(fitFontSize('Kurz', box)).toBeLessThanOrEqual(box.height * 0.8);
    expect(fitFontSize('Ein sehr langer Titel über viele Wörter hinweg', box)).toBeLessThan(
      fitFontSize('Kurz', box)
    );
  });
});

describe('buildOverlayImages', () => {
  it('draws a hook title as a PNG the size of its box, placed at the box', async () => {
    const r = await buildOverlayImages(
      timeline([
        {
          kind: 'titel',
          preset: 'hook',
          text: 'Klimaschutz jetzt',
          atUnit: 'c1.s1',
          durationSeconds: 3,
        },
      ]),
      OUT,
      opts()
    );
    expect(r.overlays).toHaveLength(1);
    const o = r.overlays[0];
    const box = boxFor('hook', OUT);
    expect([o.x, o.y, o.from, o.to]).toEqual([box.left, box.top, 0, 3]);
    const m = await meta(o.path);
    expect([m.width, m.height]).toEqual([box.width, box.height]);
    // Transparent in the corner, drawn at the centre.
    const { data, info } = await sharp(o.path).raw().toBuffer({ resolveWithObject: true });
    const alpha = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];
    expect(alpha(1, 1)).toBe(0);
    const coverage = Array.from({ length: info.width }, (_, x) =>
      alpha(x, info.height >> 1)
    ).filter((a) => a > 0);
    expect(coverage.length).toBeGreaterThan(50);
  });

  it('statement: timed to its sentence; a face under it moves it above the captions', async () => {
    const r = await buildOverlayImages(
      timeline([
        {
          kind: 'titel',
          preset: 'statement',
          text: 'Das ist es',
          atUnit: 'c1.s2',
          durationSeconds: 2,
        },
      ]),
      OUT,
      opts()
    );
    expect(r.overlays[0]).toMatchObject({ y: boxFor('statement', OUT).top, from: 5, to: 7 });

    const withFace = await buildOverlayImages(
      timeline(
        [
          {
            kind: 'titel',
            preset: 'statement',
            text: 'Das ist es',
            atUnit: 'c1.s1',
            durationSeconds: 2,
          },
        ],
        {},
        face({ y: 0.35, h: 0.106 })
      ),
      OUT,
      opts()
    );
    expect(withFace.overlays[0].y).toBe(Math.round(1920 * 0.6 - boxFor('statement', OUT).height));
  });

  it('lower third: name and role at their boxes; role skipped when empty, nothing without person', async () => {
    const bauchbinde: Overlay = { kind: 'bauchbinde', atUnit: 'c1.s1', durationSeconds: 4 };
    const r = await buildOverlayImages(timeline([bauchbinde]), OUT, opts());
    expect(r.overlays.map((o) => [o.x, o.y])).toEqual([
      [boxFor('name', OUT).left, boxFor('name', OUT).top],
      [boxFor('rolle', OUT).left, boxFor('rolle', OUT).top],
    ]);
    const m = await meta(r.overlays[0].path);
    expect([m.width, m.height]).toEqual([boxFor('name', OUT).width, boxFor('name', OUT).height]);

    const noRole = await buildOverlayImages(
      timeline([bauchbinde], { person: { name: 'Anna', role: ' ' } }),
      OUT,
      opts()
    );
    expect(noRole.overlays).toHaveLength(1);
    const noPerson = await buildOverlayImages(
      timeline([bauchbinde], { person: null }),
      OUT,
      opts()
    );
    expect(noPerson.overlays).toHaveLength(0);
  });

  it('a title during the lower third sits above it', async () => {
    const r = await buildOverlayImages(
      timeline(
        [
          { kind: 'bauchbinde', atUnit: 'c1.s1', durationSeconds: 4 },
          { kind: 'titel', preset: 'hook', text: 'Titel', atUnit: 'c1.s1', durationSeconds: 3 },
        ],
        {},
        face({ y: 0.35, h: 0.106 })
      ),
      OUT,
      opts()
    );
    expect(r.overlays[2].y + boxFor('hook', OUT).height).toBe(Math.round(1920 * (0.5 - 0.02)));
  });

  it('logo: the Abspann leaves the corner to a face on the right, the corner logo stays', async () => {
    const t = timeline([
      { kind: 'logo', placement: 'ecke' },
      { kind: 'logo', placement: 'abspann' },
    ]);
    const pieces = t.pieces.map((p) => ({ ...p, faceBox: face({ x: 0.6 }) }));
    const { overlays } = await buildOverlayImages({ ...t, pieces }, OUT, opts());
    expect(overlays.map((o) => o.x)).toEqual([756, 65]);
  });

  it('logo: corner for the whole video, Abspann in the same box for the last 2.5 s, variant per locale', async () => {
    const de = await buildOverlayImages(
      timeline([
        { kind: 'logo', placement: 'ecke' },
        { kind: 'logo', placement: 'abspann' },
      ]),
      OUT,
      opts()
    );
    const [corner, abspann] = de.overlays;
    expect(corner).toMatchObject({ x: 756, y: 96, from: 0, to: 10 });
    expect(abspann).toMatchObject({ x: corner.x, y: corner.y, from: 7.5, to: 10 });
    const m = await meta(abspann.path);
    expect([m.width, m.height]).toEqual([259, 130]);

    // Same tmpDir, same file names: read each variant before drawing the next.
    const pixels = async (locale: 'de-DE' | 'de-AT') => {
      const r = await buildOverlayImages(
        timeline([{ kind: 'logo', placement: 'ecke' }], { locale }),
        OUT,
        opts()
      );
      return sharp(r.overlays[0].path).raw().toBuffer();
    };
    expect(await pixels('de-AT')).not.toEqual(await pixels('de-DE'));
    const paths = defaultLogoPaths();
    expect(paths['de-DE']).toContain('gruene-de-logo-weiss');
    expect(paths['de-AT']).toContain('gruene-at-logo-weiss');
    expect(existsSync(paths['de-DE']) && existsSync(paths['de-AT'])).toBe(true);
  });

  it('draws with the bundled Raleway when the brand fonts are missing; a missing logo is skipped', async () => {
    const r = await buildOverlayImages(
      timeline([
        {
          kind: 'titel',
          preset: 'hook',
          text: 'Klimaschutz jetzt',
          atUnit: 'c1.s1',
          durationSeconds: 3,
        },
        { kind: 'logo', placement: 'ecke' },
      ]),
      OUT,
      {
        ...opts(),
        fontsAvailable: false,
        logoPaths: { 'de-DE': '/nope/logo.png', 'de-AT': '/nope/logo.png' },
      }
    );
    expect(r.overlays).toHaveLength(1);
    expect((await meta(r.overlays[0].path)).width).toBe(boxFor('hook', OUT).width);
  });

  it('assets: vollbild fills the frame, picture-in-picture and sticker keep their box', async () => {
    const r = await buildOverlayImages(
      timeline([
        { kind: 'asset', assetId: 'img1', layout: 'vollbild', atUnit: 'c1.s1', durationSeconds: 2 },
        {
          kind: 'asset',
          assetId: 'img1',
          layout: 'bild-im-bild',
          atUnit: 'c1.s1',
          durationSeconds: 2,
        },
        { kind: 'asset', assetId: 'img1', layout: 'sticker', atUnit: 'c1.s2', durationSeconds: 2 },
        { kind: 'asset', assetId: 'mus1', layout: 'sticker', atUnit: 'c1.s2', durationSeconds: 2 },
        {
          kind: 'asset',
          assetId: 'missing',
          layout: 'sticker',
          atUnit: 'c1.s2',
          durationSeconds: 2,
        },
      ]),
      OUT,
      opts()
    );
    expect(r.overlays).toHaveLength(3);
    const sizes = await Promise.all(r.overlays.map(async (o) => (await meta(o.path)).width));
    expect(sizes).toEqual([1080, 756, 378]);
    expect([r.overlays[0].x, r.overlays[0].y]).toEqual([0, 0]);
    expect([r.overlays[2].from, r.overlays[2].to]).toEqual([5, 7]);
  });

  it('assets step aside from a face on the right', async () => {
    const r = await buildOverlayImages(
      timeline(
        [
          {
            kind: 'asset',
            assetId: 'img1',
            layout: 'sticker',
            atUnit: 'c1.s1',
            durationSeconds: 2,
          },
        ],
        {},
        face({ x: 0.6, w: 0.3 })
      ),
      OUT,
      opts()
    );
    expect(r.overlays[0].x).toBe(54);
  });

  it('b-roll and music come back as inputs with the editor volumes', async () => {
    const r = await buildOverlayImages(
      timeline([
        { kind: 'broll', clipId: 'b1', sourceStart: 3, atUnit: 'c1.s2', durationSeconds: 2 },
      ]),
      OUT,
      { ...opts(), brollPaths: new Map([['b1', '/in/b.mp4']]) }
    );
    expect(r.broll).toEqual([{ path: '/in/b.mp4', sourceStart: 3, from: 5, to: 7 }]);
    expect(r.music).toBeNull();

    const tl = timeline([]);
    const withVolume = (volume: 'leise' | 'mittel') =>
      buildOverlayImages(
        { ...tl, edl: { ...tl.edl, music: { assetId: 'mus1', volume } } as VideoAiTimeline['edl'] },
        OUT,
        { ...opts(), assetPaths: new Map([['mus1', '/in/m.mp3']]) }
      );
    expect((await withVolume('leise')).music).toEqual({
      path: '/in/m.mp3',
      volume: 0.12,
      seconds: 10,
    });
    expect((await withVolume('mittel')).music?.volume).toBe(0.25);
  });
});

describe('render graph with b-roll and music', () => {
  const base: RenderGraphInput = {
    timeline: timeline([]),
    sources: new Map([['c1', { path: '/in/a.mp4', width: 1920, height: 1080, hasAudio: true }]]),
    overlays: [{ path: '/o/0.png', x: 0, y: 0, from: 0, to: 2 }],
    assPath: null,
    output: { width: 540, height: 960, fps: 30 },
    outputPath: '/out/x.mp4',
  };
  const graphOf = (a: string[]) => a[a.indexOf('-filter_complex') + 1];

  it('appends b-roll and music inputs after the overlay PNGs, music ducked by the speech', () => {
    const args = buildRenderGraph({
      ...base,
      broll: [{ path: '/in/b.mp4', sourceStart: 3, from: 5, to: 7 }],
      music: { path: '/in/m.mp3', volume: 0.25, seconds: 10 },
    });
    // The two pieces continue each other in the source, so they are one input (0);
    // 1 overlay (1), b-roll (2), music (3).
    const inputs = args.filter((_, i) => args[i - 1] === '-i');
    expect(inputs).toEqual(['/in/a.mp4', '/o/0.png', '/in/b.mp4', '/in/m.mp3']);
    const g = graphOf(args);
    expect(g).toContain('[2:v]');
    expect(g).toContain('[3:a]');
    expect(g).toContain('sidechaincompress');
    expect(g).toContain('volume=0.25');
    expect(g).toContain('afade=t=in:d=1');
    expect(g).toContain('afade=t=out:st=8:d=2');
    expect(args[args.lastIndexOf('-map') + 1]).toBe('[amix]');
    // B-roll is laid under the PNG overlays.
    expect(g.indexOf('[vb0]')).toBeLessThan(g.indexOf('[vo0]'));
  });

  it('without b-roll or music nothing changes', () => {
    const g = graphOf(buildRenderGraph(base));
    expect(g).not.toContain('sidechaincompress');
    expect(g).toContain('[aout]');
  });
});

describe('ffmpeg', () => {
  it.skipIf(!existsSync(ffmpegPath))(
    'renders a title, b-roll and ducked music',
    async () => {
      const work = await mkdtemp(path.join(os.tmpdir(), 'overlay-ffmpeg-'));
      try {
        const out540 = { width: 540, height: 960 };
        const tl = timeline([
          {
            kind: 'titel',
            preset: 'hook',
            text: 'Klimaschutz jetzt',
            atUnit: 'c1.s1',
            durationSeconds: 1,
          },
        ]);
        tl.duration = 2;
        tl.pieces = [{ ...tl.pieces[0], sourceEnd: 2, outEnd: 2 }];
        const r = await buildOverlayImages(tl, out540, { ...opts(), tmpDir: work });
        const src = path.join(work, 'src.mp4');
        const tone = path.join(work, 'tone.wav');
        await run(ffmpegPath, [
          '-v',
          'error',
          '-y',
          '-f',
          'lavfi',
          '-i',
          'testsrc=size=540x960:rate=30:duration=2',
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=300:duration=2',
          '-shortest',
          '-pix_fmt',
          'yuv420p',
          src,
        ]);
        await run(ffmpegPath, [
          '-v',
          'error',
          '-y',
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=440:duration=3',
          tone,
        ]);
        const outFile = path.join(work, 'out.mp4');
        const args = buildRenderGraph({
          timeline: tl,
          sources: new Map([['c1', { path: src, width: 540, height: 960, hasAudio: true }]]),
          overlays: r.overlays,
          broll: [{ path: src, sourceStart: 0, from: 1, to: 2 }],
          music: { path: tone, volume: 0.25, seconds: 2 },
          assPath: null,
          output: { ...out540, fps: 30 },
          outputPath: outFile,
        });
        await run(ffmpegPath, ['-v', 'error', ...args]);
        expect(existsSync(outFile)).toBe(true);
      } finally {
        await rm(work, { recursive: true, force: true });
      }
    },
    60_000
  );
});
