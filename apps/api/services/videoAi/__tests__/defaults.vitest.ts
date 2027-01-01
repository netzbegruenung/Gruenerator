import { describe, expect, it } from 'vitest';

import { completeBrief } from '../defaults.js';
import { withAutoRoles } from '../projectContext.js';
import { type StoredClipAnalysis } from '../projectTypes.js';

function clip(clipId: string, words: number): StoredClipAnalysis {
  return {
    clipId,
    role: 'footage',
    proxyMediaId: 'p',
    proxyShareToken: 't',
    duration: 10,
    width: null,
    height: null,
    words: Array.from({ length: words }, (_, i) => ({ word: 'wort', start: i, end: i + 0.5 })),
    detectors: {
      sceneCuts: [],
      quality: [],
    },
    cells: [],
  };
}

describe('withAutoRoles', () => {
  it('turns quiet clips into b-roll while another clip speaks', () => {
    const result = withAutoRoles({ clips: [clip('c1', 40), clip('c2', 0)], assets: [] });
    expect(result.clips.map((c) => c.role)).toEqual(['footage', 'broll']);
  });

  it('keeps a clip with a few words as footage, so its sentences are never lost silently', () => {
    const analysis = { clips: [clip('c1', 40), clip('c2', 8), clip('c3', 0)], assets: [] };
    expect(withAutoRoles(analysis).clips.map((c) => c.role)).toEqual([
      'footage',
      'footage',
      'broll',
    ]);
  });

  it('leaves a lone quiet clip alone', () => {
    const analysis = { clips: [clip('c1', 3)], assets: [] };
    expect(withAutoRoles(analysis)).toBe(analysis);
  });
});

describe('completeBrief', () => {
  it('needs nothing but the files', () => {
    const brief = completeBrief([
      { id: 'c1', mediaId: 'm', role: 'footage', title: 'IMG_0042.MOV' },
    ]);
    expect(brief).toEqual({ title: 'IMG_0042', format: '9:16', style: 'talking-head-dynamisch' });
  });

  it('keeps the names the transcription should spell right', () => {
    const inputs = [{ id: 'c1', mediaId: 'm', role: 'footage' as const, title: 'a.mov' }];
    expect(completeBrief(inputs, 'statement', { keyterms: ['Wolfsteiner'] }).keyterms).toEqual([
      'Wolfsteiner',
    ]);
    expect(completeBrief(inputs, 'statement', { keyterms: [] }).keyterms).toBeUndefined();
  });

  it('takes the topic and turns the wanted length into a range', () => {
    const inputs = [{ id: 'c1', mediaId: 'm', role: 'footage' as const, title: 'a.mov' }];
    expect(
      completeBrief(inputs, 'statement', { topic: 'Radweg', targetSeconds: 60 })
    ).toMatchObject({ topic: 'Radweg', target: { minSeconds: 42, maxSeconds: 60 } });
  });
});
