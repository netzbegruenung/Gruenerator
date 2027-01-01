import { describe, expect, it } from 'vitest';

import { isFrontal, isSignWindow, mouthMotion, reliableBox } from '../faces/faceRules.js';
import { type DetectedFace } from '../faces/yunet.js';

function face(over: Partial<DetectedFace> = {}): DetectedFace {
  // 100 px box at (100, 100): eyes 30 px apart, nose centred, mouth below.
  return {
    x: 100,
    y: 100,
    w: 100,
    h: 120,
    score: 0.9,
    landmarks: [
      [135, 140],
      [165, 140],
      [150, 160],
      [138, 185],
      [162, 185],
    ],
    ...over,
  };
}

describe('isFrontal', () => {
  it('accepts frontal landmarks', () => {
    expect(isFrontal(face())).toBe(true);
  });

  it('rejects a nose 0.15 of the width outside the eyes', () => {
    const f = face();
    f.landmarks[2] = [165 + 15, 160];
    expect(isFrontal(f)).toBe(false);
  });

  it('rejects a collapsed eye span', () => {
    const f = face();
    f.landmarks[0] = [148, 140];
    f.landmarks[1] = [152, 140];
    expect(isFrontal(f)).toBe(false);
  });
});

describe('reliableBox', () => {
  it('accepts a normal face', () => {
    expect(reliableBox(face({ x: 300, w: 100 }), 640)).toBe(true);
  });
  it('rejects the back of a head (score 0.64)', () => {
    expect(reliableBox(face({ score: 0.64 }), 640)).toBe(false);
  });
  it('rejects a box 0.6 of the frame wide', () => {
    expect(reliableBox(face({ x: 100, w: 384 }), 640)).toBe(false);
  });
  it('rejects a 0.25 wide box on the left edge', () => {
    expect(reliableBox(face({ x: 0, w: 160 }), 640)).toBe(false);
  });
});

describe('isSignWindow', () => {
  it('flags a small box top right', () => {
    expect(isSignWindow({ cx: 0.85, cy: 0.2, w: 0.06 })).toBe(true);
  });
  it('keeps a small box lower down', () => {
    expect(isSignWindow({ cx: 0.85, cy: 0.6, w: 0.06 })).toBe(false);
  });
});

describe('mouthMotion', () => {
  const W = 400;
  const H = 400;
  it('is 0 for identical images', () => {
    const g = new Uint8Array(W * H).fill(100);
    expect(mouthMotion(face(), g, g, W, H)).toBe(0);
  });
  it('measures the grey shift inside the mouth box', () => {
    const a = new Uint8Array(W * H).fill(100);
    const b = new Uint8Array(W * H).fill(120);
    expect(mouthMotion(face(), a, b, W, H)).toBeCloseTo(20, 5);
  });
});
