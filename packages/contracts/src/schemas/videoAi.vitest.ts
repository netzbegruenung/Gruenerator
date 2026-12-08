import { describe, expect, it } from 'vitest';

import { videoAiSegmentSchema, videoAiTimelineSchema } from './videoAi.js';

const basePiece = {
  segmentIndex: 0,
  unitId: 'c1.s1',
  clipId: 'c1',
  sourceStart: 0,
  sourceEnd: 2,
  outStart: 0,
  outEnd: 2,
};

const pieceCrop = (piece: Record<string, unknown>) =>
  videoAiTimelineSchema.shape.pieces.element.safeParse(piece);

describe('videoAi timeline piece crop', () => {
  it('parses a piece without crop (legacy)', () => {
    expect(pieceCrop(basePiece).success).toBe(true);
  });

  it('parses a crop track with a hard cut', () => {
    const res = pieceCrop({
      ...basePiece,
      crop: {
        mode: 'crop',
        keys: [
          { t: 0, x: 0.3 },
          { t: 2, x: 0.3 },
          { t: 2, x: 0.7 },
        ],
      },
    });
    expect(res.success).toBe(true);
    expect(res.success && res.data.crop?.keys).toHaveLength(3);
  });

  it('rejects x outside 0..1', () => {
    const res = pieceCrop({ ...basePiece, crop: { mode: 'crop', keys: [{ t: 0, x: 1.2 }] } });
    expect(res.success).toBe(false);
  });
});

describe('videoAi segment framingManual', () => {
  it('parses the flag', () => {
    expect(
      videoAiSegmentSchema.safeParse({ unitId: 'c1.s1', framing: 'links', framingManual: true })
        .success
    ).toBe(true);
  });
  it('parses a segment without the flag', () => {
    expect(videoAiSegmentSchema.safeParse({ unitId: 'c1.s1' }).success).toBe(true);
  });
  it('keeps the flag in parsed output', () => {
    const res = videoAiSegmentSchema.parse({ unitId: 'c1.s1', framingManual: true });
    expect(res.framingManual).toBe(true);
  });
});
