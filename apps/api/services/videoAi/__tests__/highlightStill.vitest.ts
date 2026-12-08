import { describe, expect, it } from 'vitest';

import { extractStill, resolveStillSource, stillArgs } from '../highlights/highlightStill.js';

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
    expect(args).toContain('scale=-2:640');
    expect(args.at(-1)).toBe('pipe:1');
  });
});

describe('resolveStillSource', () => {
  it('points at the proxy of the clip, 3 s into the range', () => {
    const row = { highlights: [highlight()], analysis: analysis() };
    expect(resolveStillSource(row, 'h1', path)).toEqual({
      path: '/media/tok/media.mp4',
      seconds: 68,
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

const TESTSET = process.env.VIDEO_AI_TESTSET_DIR;
describe.skipIf(!TESTSET)('extractStill (real ffmpeg)', () => {
  it('returns a jpeg', async () => {
    const jpeg = await extractStill(`${TESTSET}/src/lanz-a.mp4`, 5);
    expect(jpeg[0]).toBe(0xff);
    expect(jpeg[1]).toBe(0xd8);
  }, 60_000);
});
