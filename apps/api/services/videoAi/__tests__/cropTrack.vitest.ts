import { describe, expect, it } from 'vitest';

import {
  deriveCrop,
  faceBoxFor,
  MOTION_THRESHOLD,
  SAMPLE_INTERVAL,
  windowFraction,
} from '../faces/cropTrack.js';
import { type FaceSample, type FaceTrack } from '../faces/observeFaces.js';

type Face = FaceSample['faces'][number];

function face(cx: number, opts: { speaking?: boolean; w?: number; frontal?: boolean } = {}): Face {
  const w = opts.w ?? 0.1;
  return {
    cx,
    cy: 0.4,
    w,
    h: w * 1.3,
    score: 0.9,
    motion: opts.speaking ? MOTION_THRESHOLD + 2 : 0,
    frontal: opts.frontal ?? true,
  };
}

/** Samples at the real spacing, `seconds` long; `at` builds the faces of each sample time. */
function track(seconds: number, at: (t: number) => Face[]): FaceTrack {
  const samples: FaceSample[] = [];
  for (let t = 0; t < seconds; t += SAMPLE_INTERVAL) samples.push({ t, faces: at(t) });
  return { version: 1, samples };
}

const SOURCE = { width: 1920, height: 1080 };
const piece = { sourceStart: 0, sourceEnd: 10, outStart: 0 };
const base = { source: SOURCE, format: '9:16' as const, sceneCuts: [], zoom: null };

describe('windowFraction', () => {
  it('is 0.316 for 16:9 to 9:16 and full for a portrait source', () => {
    expect(windowFraction(SOURCE, '9:16')).toBeCloseTo(0.316, 3);
    expect(windowFraction({ width: 1080, height: 1920 }, '9:16')).toBeGreaterThanOrEqual(0.98);
  });
});

describe('deriveCrop', () => {
  it('returns null for a portrait source or a missing track', () => {
    const t = track(10, () => [face(0.5, { speaking: true })]);
    expect(
      deriveCrop({ ...base, track: t, source: { width: 1080, height: 1920 }, piece })
    ).toBeNull();
    expect(deriveCrop({ ...base, track: undefined, piece })).toBeNull();
    expect(deriveCrop({ ...base, track: null, piece })).toBeNull();
  });

  it('holds one person at x = 0.7 with at most two keys', () => {
    const f = windowFraction(SOURCE, '9:16');
    const crop = deriveCrop({
      ...base,
      track: track(10, () => [face(0.7, { speaking: true })]),
      piece,
    });
    expect(crop?.mode).toBe('crop');
    expect(crop!.keys.length).toBeLessThanOrEqual(2);
    for (const k of crop!.keys) expect(k.x).toBeCloseTo(Math.min(0.7, 1 - f / 2), 2);
  });

  it('cuts hard once when the speaker changes, ignoring single glances', () => {
    const t = track(10, (s) => {
      const leftSpeaks = s < 5;
      const glance = s === 2 || s === 7;
      const left = leftSpeaks !== glance;
      return [face(0.25, { speaking: left }), face(0.75, { speaking: !left })];
    });
    const crop = deriveCrop({ ...base, track: t, piece })!;
    expect(crop.mode).toBe('crop');
    const moves = crop.keys.filter((k, i) => i > 0 && k.x !== crop.keys[i - 1].x);
    expect(moves).toHaveLength(1);
    expect(crop.keys[0].x).toBeCloseTo(0.25, 1);
    const end = crop.keys[crop.keys.length - 1];
    expect(end.x).toBeCloseTo(0.75, 1);
    // No sideways pan: the old and the new framing share one key time.
    const before = crop.keys[crop.keys.length - 2];
    expect(before.x).toBeCloseTo(0.25, 1);
    expect(end.t).toBe(before.t);
  });

  it('jumps hard at a scene cut', () => {
    const t = track(10, (s) => [face(s < 4 ? 0.3 : 0.7, { speaking: true })]);
    const crop = deriveCrop({ ...base, track: t, piece, sceneCuts: [4] })!;
    const at4 = crop.keys.filter((k) => k.t === 4);
    expect(at4).toHaveLength(2);
    expect(at4[0].x).toBeCloseTo(0.3, 1);
    expect(at4[1].x).toBeCloseTo(0.7, 1);
  });

  it('fits when nobody is visible', () => {
    const crop = deriveCrop({
      ...base,
      track: track(10, () => []),
      piece: { ...piece, outStart: 2 },
    });
    expect(crop).toEqual({ mode: 'fit', keys: [{ t: 2, x: 0.5 }] });
  });

  it('fits when two people are visible, nobody clearly speaks and they do not fit the window', () => {
    const crop = deriveCrop({ ...base, track: track(10, () => [face(0.25), face(0.75)]), piece });
    expect(crop?.mode).toBe('fit');
  });

  it('fits a wide shot where a single small face shows only now and then (#6341)', () => {
    // 10 samples, a face in 2 of them: below MIN_CROP_SHARE.
    const t = track(10, (s) =>
      s === 3 || s === 7 ? [face(0.8, { speaking: true, w: 0.04 })] : []
    );
    expect(deriveCrop({ ...base, track: t, piece })?.mode).toBe('fit');
  });

  it('still crops when the speaker is found in a third of the samples', () => {
    const t = track(9, (s) => (s % 3 === 0 ? [face(0.2, { speaking: true, w: 0.05 })] : []));
    const crop = deriveCrop({ ...base, track: t, piece: { ...piece, sourceEnd: 9 } });
    expect(crop?.mode).toBe('crop');
  });

  it('sets scale and y for zoom nah', () => {
    const crop = deriveCrop({
      ...base,
      zoom: 'nah',
      track: track(10, () => [face(0.5, { speaking: true })]),
      piece,
    })!;
    for (const k of crop.keys) {
      expect(k.scale).toBe(0.8);
      expect(k.y).toBeCloseTo(0.4, 2);
    }
  });

  it('starts its keys at outStart', () => {
    const crop = deriveCrop({
      ...base,
      track: track(13, () => [face(0.5, { speaking: true })]),
      piece: { sourceStart: 3, sourceEnd: 13, outStart: 10 },
    })!;
    expect(crop.keys[0].t).toBe(10);
  });
  it('treats a cut exactly at a sample time as the start of the next shot', () => {
    const t = track(10, (s) => [face(s < 4 ? 0.3 : 0.7, { speaking: true })]);
    const crop = deriveCrop({ ...base, track: t, piece, sceneCuts: [4] })!;
    const at4 = crop.keys.filter((k) => k.t === 4);
    expect(at4[1].x).toBeCloseTo(0.7, 1);
  });

  it('ignores scene cuts outside the piece', () => {
    const t = track(10, () => [face(0.5, { speaking: true })]);
    const crop = deriveCrop({ ...base, track: t, piece, sceneCuts: [-2, 0, 10, 15] })!;
    expect(crop.mode).toBe('crop');
    expect(crop.keys).toHaveLength(1);
  });

  it('crops a 0.6 s piece between samples of a clear speaker', () => {
    const t = track(10, () => [face(0.7, { speaking: true })]);
    const crop = deriveCrop({
      ...base,
      track: t,
      piece: { sourceStart: 2.2, sourceEnd: 2.8, outStart: 5 },
    })!;
    expect(crop.mode).toBe('crop');
    expect(crop.keys[0].t).toBe(5);
  });

  it('crops a mixed piece and holds the last crop value in the faceless shot', () => {
    const t = track(10, (s) => (s < 5 ? [face(0.7, { speaking: true })] : []));
    const crop = deriveCrop({ ...base, track: t, piece, sceneCuts: [5] })!;
    expect(crop.mode).toBe('crop');
    expect(new Set(crop.keys.map((k) => k.x)).size).toBe(1);
  });

  it('returns null for a track format it does not know', () => {
    const t = {
      ...track(10, () => [face(0.7, { speaking: true })]),
      version: 2,
    } as unknown as FaceTrack;
    expect(deriveCrop({ ...base, track: t, piece })).toBeNull();
  });

  describe('sample borrow across a scene cut', () => {
    const shortPiece = { sourceStart: 4.2, sourceEnd: 5, outStart: 0 };
    const sample = (t: number, cx: number): FaceSample => ({
      t,
      faces: [face(cx, { speaking: true })],
    });

    it('borrows the sample before the cut (sample-free shot, cut at its end)', () => {
      // No sample lies in [4.2, 5); the sample at 5 is on the other side of the cut at 5.
      const t: FaceTrack = { version: 1, samples: [sample(4, 0.7), sample(5, 0.2)] };
      const crop = deriveCrop({ ...base, track: t, piece: shortPiece, sceneCuts: [5] })!;
      expect(crop.mode).toBe('crop');
      expect(crop.keys[0].x).toBeCloseTo(0.7, 1);
    });

    it('fits when the only nearby sample lies across the cut', () => {
      const t: FaceTrack = { version: 1, samples: [sample(5, 0.7)] };
      const crop = deriveCrop({ ...base, track: t, piece: shortPiece, sceneCuts: [5] })!;
      expect(crop.mode).toBe('fit');
    });
  });
});

describe('faceBoxFor', () => {
  const t = track(10, () => [face(0.7, { speaking: true })]);
  const input = { track: t, source: SOURCE, format: '9:16' as const, piece };

  it('centres a person at x 0.7 when the crop window is centred on them', () => {
    const crop = deriveCrop({ ...base, track: t, piece });
    const box = faceBoxFor({ ...input, crop });
    expect(box).not.toBeNull();
    expect(box!.x + box!.w / 2).toBeCloseTo(0.5, 2);
    expect(box!.w).toBeCloseTo(0.1 / windowFraction(SOURCE, '9:16'), 2);
  });

  it('maps through the letterboxed whole frame for fit', () => {
    const box = faceBoxFor({ ...input, crop: { mode: 'fit', keys: [{ t: 0, x: 0.5 }] } });
    expect(box!.x + box!.w / 2).toBeCloseTo(0.7, 2);
    // 16:9 in 9:16: the picture is a band around the middle of the frame.
    expect(box!.y).toBeGreaterThan(0.35);
    expect(box!.y).toBeLessThan(0.5);
  });

  it('is null without a track, a source or a frontal face', () => {
    expect(faceBoxFor({ ...input, track: null, crop: null })).toBeNull();
    expect(faceBoxFor({ ...input, source: null, crop: null })).toBeNull();
    const noFace = track(10, () => [face(0.7, { frontal: false })]);
    expect(faceBoxFor({ ...input, track: noFace, crop: null })).toBeNull();
  });
});
