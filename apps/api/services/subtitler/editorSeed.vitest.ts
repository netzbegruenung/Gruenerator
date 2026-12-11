import { describe, expect, it, vi } from 'vitest';

vi.mock('../sharedMediaService.js', () => ({ getSharedMediaService: vi.fn() }));

import { getSharedMediaService } from '../sharedMediaService.js';
import {
  aspectRatioFor,
  buildEditorSeed,
  buildMediaEditorSeed,
  captionTemplateFor,
  clipStartsFor,
  displaySize,
  heightPreferenceFor,
  wordsForEditor,
} from './editorSeed.js';

describe('wordsForEditor', () => {
  const segments = [
    { text: 'Hallo zusammen.', startTime: 0, endTime: 1 },
    { text: 'Wir sind hier', startTime: 2, endTime: 3.5 },
  ];

  it('keeps the provider words while they still say what the segments say', () => {
    const stored = [
      { word: 'Hallo', start: 0, end: 0.4 },
      { word: 'zusammen.', start: 0.5, end: 1 },
      { word: 'Wir', start: 2, end: 2.3 },
      { word: 'sind', start: 2.4, end: 2.9 },
      { word: 'hier', start: 3, end: 3.5 },
    ];
    expect(wordsForEditor(stored, segments)).toBe(stored);
  });

  it('spreads the segment words evenly once the text was edited', () => {
    const stored = [{ word: 'Halo', start: 0, end: 1 }];
    expect(wordsForEditor(stored, segments)).toEqual([
      { word: 'Hallo', start: 0, end: 0.5 },
      { word: 'zusammen.', start: 0.5, end: 1 },
      { word: 'Wir', start: 2, end: 2.5 },
      { word: 'sind', start: 2.5, end: 3 },
      { word: 'hier', start: 3, end: 3.5 },
    ]);
  });

  it('derives words for projects saved before words were stored', () => {
    expect(wordsForEditor(null, segments)).toHaveLength(5);
  });
});

describe('aspectRatioFor / displaySize', () => {
  it('picks the nearest canvas; stored sizes are already rotated', () => {
    expect(aspectRatioFor(displaySize({ width: 1080, height: 1920, rotation: '90' }))).toBe('9:16');
    expect(aspectRatioFor(displaySize({ width: 1920, height: 1080 }))).toBe('16:9');
    expect(aspectRatioFor(displaySize({ width: 1080, height: 1350 }))).toBe('4:5');
    expect(aspectRatioFor(null)).toBe('9:16');
  });
});

describe('captionTemplateFor', () => {
  it('maps every subtitler look to an editor template (DE)', () => {
    expect(captionTemplateFor('shadow')).toBe('schlagschatten');
    expect(captionTemplateFor('clean')).toBe('weiss');
    expect(captionTemplateFor('tanne')).toBe('balken-tanne');
    expect(captionTemplateFor('standard')).toBe('balken-schwarz');
    expect(captionTemplateFor(null)).toBe('schlagschatten');
  });

  it('uses the Gotham templates for Austria', () => {
    expect(captionTemplateFor('shadow', 'de-AT')).toBe('at-schlagschatten');
    expect(captionTemplateFor('clean', 'de-AT')).toBe('at-weiss');
    expect(captionTemplateFor('tanne', 'de-AT')).toBe('at-balken-gruen');
    expect(captionTemplateFor('standard', 'de-AT')).toBe('at-balken-schwarz');
    expect(captionTemplateFor('unknown', 'de-AT')).toBe('at-schlagschatten');
  });
});

describe('heightPreferenceFor', () => {
  it('defaults to tief', () => {
    expect(heightPreferenceFor('standard')).toBe('standard');
    expect(heightPreferenceFor('tief')).toBe('tief');
    expect(heightPreferenceFor(null)).toBe('tief');
  });
});

describe('clipStartsFor', () => {
  it('turns joined part lengths into clip starts', () => {
    expect(clipStartsFor({ parts: [4, 2.5, 3] })).toEqual([0, 4, 6.5]);
    expect(clipStartsFor({})).toEqual([0]);
  });
});

describe('buildEditorSeed', () => {
  it('makes one Mediathek copy when two seed calls overlap', async () => {
    const createVideoShare = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 5));
      return { shareToken: 'tok' };
    });
    vi.mocked(getSharedMediaService).mockReturnValue({
      findProjectVideoShare: vi.fn(async () => null),
      createVideoShare,
    } as never);
    const service = {
      getProjectById: vi.fn(async () => ({
        user_id: 'u1',
        title: 'T',
        video_metadata: { duration: 3 },
        subtitles: 'Hallo',
        style_preference: 'standard',
        height_preference: 'tief',
      })),
      getVideoSource: vi.fn(async () => ({ path: '/tmp/v.mp4' })),
    } as never;
    const [a, b] = await Promise.all([
      buildEditorSeed(service, 'u1', 'p1'),
      buildEditorSeed(service, 'u1', 'p1'),
    ]);
    expect(createVideoShare).toHaveBeenCalledTimes(1);
    expect(a.status).toBe('ok');
    expect(b.status).toBe('ok');
  });
});

describe('buildMediaEditorSeed', () => {
  const item = {
    share_token: 'tok',
    title: null,
    original_filename: 'rede.mp4',
    duration: 12.5,
    image_metadata: { width: 1920, height: 1080 },
  };

  it('is one clip without words, on the canvas closest to the video', () => {
    expect(buildMediaEditorSeed(item)).toEqual({
      title: 'rede.mp4',
      video: { shareToken: 'tok', duration: 12.5, width: 1920, height: 1080, clipStarts: [0] },
      aspectRatio: '16:9',
      captionTemplate: 'schlagschatten',
      heightPreference: 'tief',
      words: [],
    });
  });

  it('falls back to 9:16 and a zero duration while the poster job has not probed it', () => {
    const seed = buildMediaEditorSeed({ ...item, duration: null, image_metadata: null }, 'de-AT');
    expect(seed.aspectRatio).toBe('9:16');
    expect(seed.video.duration).toBe(0);
    expect(seed.captionTemplate).toBe('at-schlagschatten');
  });
});
