import { describe, expect, it } from 'vitest';

import {
  extractStill,
  faceCenterAt,
  highlightFocusX,
  resolveMaterialStill,
  resolvePreviewToken,
  resolveStillSource,
  stillArgs,
} from '../highlights/highlightStill.js';

import type { ProjectRow } from '../projectRepository.js';

const highlight = (over: Record<string, unknown> = {}) => ({
  id: 'h1',
  fromUnit: 'c1.s4',
  toUnit: 'c1.s6',
  start: 65,
  end: 118,
  titel: 'Radwege',
  grund: '',
  score: 0.8,
  source: 'ki',
  childProjectId: null,
  ...over,
});
const analysis = (clipId = 'c1') =>
  ({
    clips: [{ clipId, proxyShareToken: 'tok' }],
    assets: [],
  }) as unknown as ProjectRow['analysis'];
const path = (rel: string) => `/media/${rel}`;

describe('stillArgs', () => {
  it('seeks before the input and writes one scaled jpeg to stdout', () => {
    const args = stillArgs('in.mp4', 12.5);
    expect(args.indexOf('-ss')).toBeLessThan(args.indexOf('-i'));
    expect(args[args.indexOf('-ss') + 1]).toBe('12.5');
    expect(args.slice(args.indexOf('-frames:v'), args.indexOf('-frames:v') + 2)).toEqual([
      '-frames:v',
      '1',
    ]);
    expect(args.find((a) => a.includes('scale=-2:640'))).toMatch(/^crop=.*ih\*9\/16.*,scale/);
    expect(args.at(-1)).toBe('pipe:1');
  });

  it('centres the 9:16 window on the face, clamped to the frame', () => {
    const vf = (x: number | null) => stillArgs('in.mp4', 1, x).find((a) => a.startsWith('crop='));
    expect(vf(0.8)).toContain('iw*0.8000-ow/2');
    expect(vf(null)).toContain('iw*0.5000-ow/2');
    expect(vf(0.8)).toContain('max(0,min(iw-ow,');
  });
});

describe('faceCenterAt', () => {
  const sample = (t: number, faces: { cx: number; w: number }[]) => ({
    t,
    faces: faces.map((f) => ({ ...f, cy: 0.4, h: f.w, score: 0.9, motion: 0, frontal: true })),
  });
  it('takes the largest face of the nearest sample within 2 s', () => {
    const track = {
      version: 1 as const,
      samples: [
        sample(60, [{ cx: 0.2, w: 0.3 }]),
        sample(68, [
          { cx: 0.3, w: 0.05 },
          { cx: 0.72, w: 0.12 },
        ]),
      ],
    };
    expect(faceCenterAt(track, 68.5)).toBe(0.72);
    expect(faceCenterAt(track, 64)).toBeNull();
    expect(faceCenterAt(null, 68)).toBeNull();
  });
});

describe('resolveStillSource', () => {
  it('points at the proxy of the clip, 3 s into the range', () => {
    const row = { highlights: [highlight()], analysis: analysis() };
    expect(resolveStillSource(row, 'h1', path)).toEqual({
      path: '/media/tok/media.mp4',
      seconds: 68,
      centerX: null,
    });
  });

  it('takes the middle of a range shorter than 6 s', () => {
    const row = { highlights: [highlight({ start: 10, end: 14 })], analysis: analysis() };
    expect(resolveStillSource(row, 'h1', path)?.seconds).toBe(12);
  });

  it('is null for an unknown highlight, malformed highlights, a missing clip or file', () => {
    const ok = { highlights: [highlight()], analysis: analysis() };
    expect(resolveStillSource(ok, 'nope', path)).toBeNull();
    expect(
      resolveStillSource({ ...ok, highlights: [{ id: 'h1' }] as never }, 'h1', path)
    ).toBeNull();
    expect(resolveStillSource({ ...ok, highlights: null }, 'h1', path)).toBeNull();
    expect(resolveStillSource({ ...ok, analysis: analysis('c2') }, 'h1', path)).toBeNull();
    expect(resolveStillSource({ ...ok, analysis: null }, 'h1', path)).toBeNull();
    expect(resolveStillSource(ok, 'h1', () => null)).toBeNull();
  });
});

describe('resolvePreviewToken', () => {
  it('is the proxy share token of the clip the highlight comes from', () => {
    const row = { highlights: [highlight()], analysis: analysis() };
    expect(resolvePreviewToken(row, 'h1')).toBe('tok');
  });

  it('is null for an unknown highlight or a missing clip', () => {
    const ok = { highlights: [highlight()], analysis: analysis() };
    expect(resolvePreviewToken(ok, 'nope')).toBeNull();
    expect(resolvePreviewToken({ ...ok, analysis: analysis('c2') }, 'h1')).toBeNull();
    expect(resolvePreviewToken({ ...ok, analysis: null }, 'h1')).toBeNull();
  });
});

describe('highlightFocusX', () => {
  it('is the face centre at the second the still shows', () => {
    const withFace = {
      clips: [
        {
          clipId: 'c1',
          proxyShareToken: 'tok',
          faces: {
            version: 1,
            samples: [{ t: 68, faces: [{ cx: 0.7, cy: 0.4, w: 0.1, h: 0.2 }] }],
          },
        },
      ],
      assets: [],
    } as unknown as ProjectRow['analysis'];
    expect(highlightFocusX(withFace, highlight())).toBe(0.7);
  });

  it('is null without faces or without the clip', () => {
    expect(highlightFocusX(analysis(), highlight())).toBeNull();
    expect(highlightFocusX(analysis('c2'), highlight())).toBeNull();
  });
});

const TESTSET = process.env.VIDEO_AI_TESTSET_DIR;
describe.skipIf(!TESTSET)('extractStill (real ffmpeg)', () => {
  it('returns a jpeg', async () => {
    const jpeg = await extractStill(`${TESTSET}/src/lanz-a.mp4`, 5, 0.9);
    expect(jpeg[0]).toBe(0xff);
    expect(jpeg[1]).toBe(0xd8);
  }, 60_000);
});

describe('resolveMaterialStill', () => {
  const words = [
    { text: 'Hallo.', start: 4, end: 5 },
    { text: 'Tschüss.', start: 9, end: 13 },
  ];
  const material = {
    clips: [{ clipId: 'c1', proxyShareToken: 'tok', duration: 20, words, unitBreaks: [0, 1] }],
    assets: [],
  } as unknown as ProjectRow['analysis'];

  it('finds a sentence and a clip, nothing else', () => {
    expect(resolveMaterialStill(material, 'c1.s2', path)).toMatchObject({
      path: '/media/tok/media.mp4',
      seconds: 10,
    });
    expect(resolveMaterialStill(material, 'c1', path)?.seconds).toBe(1);
    expect(resolveMaterialStill(material, 'c1.s9', path)).toBeNull();
    expect(resolveMaterialStill(material, 'c2', path)).toBeNull();
    expect(resolveMaterialStill(null, 'c1', path)).toBeNull();
  });
});
