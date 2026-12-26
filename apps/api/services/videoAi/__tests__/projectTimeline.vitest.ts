import { videoAiTimelineSchema, type VideoAiEdl } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { type FaceTrack } from '../faces/observeFaces.js';
import { type ProjectRow } from '../projectRepository.js';
import { compileTimeline } from '../projectTimeline.js';
import { type StoredVideoAiAnalysis, type StoredVideoAiVersion } from '../projectTypes.js';

import { radwegUnits, radwegWords, RADWEG_DURATION } from './fixtures.js';

const ROW = {
  id: '3f1c2a9e-8f5b-4a3e-9d2a-1b2c3d4e5f60',
  locale: 'de-DE',
  brief: { topic: 'Radweg', format: '9:16', style: 'talking-head-ruhig' },
  inputs: [{ id: 'c1', mediaId: 'm-1', role: 'footage', title: 'Take 1' }],
} as unknown as ProjectRow;

const faces: FaceTrack = {
  version: 1,
  samples: Array.from({ length: Math.ceil(RADWEG_DURATION) }, (_, t) => ({
    t,
    faces: [{ cx: 0.7, cy: 0.4, w: 0.1, h: 0.13, score: 0.9, motion: 0, frontal: true }],
  })),
};

function analysis(withFaces: boolean): StoredVideoAiAnalysis {
  return {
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
        ...(withFaces ? { faces } : {}),
        cells: [],
      },
    ],
    assets: [],
  };
}

function version(manualFirst: boolean): StoredVideoAiVersion {
  const edl: VideoAiEdl = {
    version: 1,
    format: '9:16',
    segments: ['c1.s5', 'c1.s6', 'c1.s7'].map((unitId, i) => ({
      unitId,
      framing: null,
      zoom: 'normal' as const,
      ...(manualFirst && i === 0 ? { framingManual: true } : {}),
    })),
    captions: { enabled: true, template: 'tanne' },
    overlays: [],
    music: null,
  };
  return {
    version: 1,
    edl,
    summary: 'Erster Schnitt',
    omitted: {},
    rationale: null,
    createdAt: '2026-12-08T00:00:00.000Z',
  };
}

describe('compileTimeline crop tracks', () => {
  it('attaches a crop to every piece and parses against the schema', () => {
    const t = compileTimeline(ROW, analysis(true), version(false), new Map());
    expect(t.pieces.length).toBeGreaterThan(0);
    for (const p of t.pieces) expect(p.crop?.mode).toBe('crop');
    expect(videoAiTimelineSchema.safeParse(t).success).toBe(true);
  });

  it('leaves the pieces of a manually framed segment without a crop', () => {
    const t = compileTimeline(ROW, analysis(true), version(true), new Map());
    for (const p of t.pieces) {
      if (p.segmentIndex === 0) expect('crop' in p).toBe(false);
      else expect(p.crop?.mode).toBe('crop');
    }
    expect(t.pieces.some((p) => p.segmentIndex !== 0)).toBe(true);
  });

  it('gives no piece a crop without a face track', () => {
    const t = compileTimeline(ROW, analysis(false), version(false), new Map());
    for (const p of t.pieces) expect('crop' in p).toBe(false);
  });
});

describe('compileTimeline face boxes', () => {
  it('puts the speaker at the middle of the output frame when the crop is centred on them', () => {
    const t = compileTimeline(ROW, analysis(true), version(false), new Map());
    for (const p of t.pieces) {
      expect(p.faceBox).toBeDefined();
      expect(p.faceBox!.x + p.faceBox!.w / 2).toBeCloseTo(0.5, 1);
    }
    expect(videoAiTimelineSchema.safeParse(t).success).toBe(true);
  });

  it('gives no faceBox without a face track', () => {
    const t = compileTimeline(ROW, analysis(false), version(false), new Map());
    for (const p of t.pieces) expect('faceBox' in p).toBe(false);
  });
});

describe('compileTimeline caption words', () => {
  it('leaves hidden words out and names the sentence of every word', () => {
    const plain = compileTimeline(ROW, analysis(false), version(false), new Map());
    const v = version(false);
    const hidden = radwegUnits().get('c1.s5')!.words[0];
    v.edl.captionFixes = [{ unitId: 'c1.s5', start: hidden.start, text: '' }];
    const t = compileTimeline(ROW, analysis(false), v, new Map());
    expect(t.words).toHaveLength(plain.words.length - 1);
    expect(t.words.some((w) => w.text === '')).toBe(false);
    expect(new Set(t.words.map((w) => w.unitId))).toEqual(new Set(['c1.s5', 'c1.s6', 'c1.s7']));
  });
});
