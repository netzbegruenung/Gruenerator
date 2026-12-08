import { describe, expect, it } from 'vitest';

import {
  videoAiEdlSchema,
  videoAiOpSchema,
  videoAiPostTextsSchema,
  videoAiProjectDtoSchema,
  videoAiRenderDtoSchema,
  videoAiSegmentSchema,
  videoAiTimelineSchema,
} from './videoAi.js';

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

const baseEdl = {
  version: 1,
  format: '9:16',
  segments: [{ unitId: 'c1.s1' }],
  captions: { enabled: true },
  overlays: [],
};

describe('videoAi hook title variants', () => {
  it('parses an EDL without variants', () => {
    expect(videoAiEdlSchema.safeParse(baseEdl).success).toBe(true);
  });
  it('parses an EDL with up to three variants', () => {
    const hookTitleVariants = [
      { art: 'widerspruch', text: 'A' },
      { art: 'ergebnis', text: 'B' },
      { art: 'frage', text: 'C' },
    ];
    expect(videoAiEdlSchema.safeParse({ ...baseEdl, hookTitleVariants }).success).toBe(true);
  });
  it('rejects a fourth variant', () => {
    const hookTitleVariants = Array.from({ length: 4 }, () => ({ art: 'frage', text: 'x' }));
    expect(videoAiEdlSchema.safeParse({ ...baseEdl, hookTitleVariants }).success).toBe(false);
  });
  it('parses the set_hook_title op', () => {
    expect(videoAiOpSchema.safeParse({ kind: 'set_hook_title', text: 'Hallo' }).success).toBe(true);
    expect(videoAiOpSchema.safeParse({ kind: 'set_hook_title', text: '' }).success).toBe(false);
  });
});

describe('videoAi timeline piece faceBox', () => {
  it('parses a piece with and without faceBox', () => {
    expect(pieceCrop({ ...basePiece, faceBox: { x: 0.4, y: 0.2, w: 0.2, h: 0.3 } }).success).toBe(
      true
    );
    expect(pieceCrop(basePiece).success).toBe(true);
  });
  it('rejects a faceBox outside 0..1', () => {
    expect(pieceCrop({ ...basePiece, faceBox: { x: 1.2, y: 0, w: 0.1, h: 0.1 } }).success).toBe(
      false
    );
  });
});

describe('videoAi render schemas', () => {
  it('accepts a partial post text record and rejects unknown platforms', () => {
    expect(videoAiPostTextsSchema.safeParse({ instagram: 'Text' }).success).toBe(true);
    expect(videoAiPostTextsSchema.safeParse({ myspace: 'Text' }).success).toBe(false);
  });

  it('parses a project DTO without renders (old rows) and a render DTO', () => {
    expect(videoAiProjectDtoSchema.shape.renders.safeParse(undefined).success).toBe(true);
    expect(
      videoAiRenderDtoSchema.safeParse({
        id: '00000000-0000-4000-8000-0000000000bb',
        version: 1,
        status: 'ready',
        error: null,
        videoShareToken: 't',
        coverShareToken: 'c',
        postTexts: { bluesky: 'x' },
        createdAt: '2026-12-09T09:00:00.000Z',
      }).success
    ).toBe(true);
  });
});
