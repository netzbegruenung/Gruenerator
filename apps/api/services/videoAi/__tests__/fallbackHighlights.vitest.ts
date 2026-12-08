import { describe, expect, it } from 'vitest';

import { fallbackHighlights } from '../highlights/fallbackHighlights.js';
import { type TranscriptUnit } from '../transcriptUnits.js';

/** `count` sentences of `words` words each, one second per word, `pause` seconds apart. */
function speech(count: number, words: number, pause: number, offset = 0): TranscriptUnit[] {
  let t = offset;
  return Array.from({ length: count }, (_, i) => {
    const ws = Array.from({ length: words }, (_, k) => ({
      word: `wort${k}`,
      start: t + k,
      end: t + k + 1,
    }));
    const unit: TranscriptUnit = {
      id: `c1.s${i + 1}`,
      clipId: 'c1',
      text: `${ws.map((w) => w.word).join(' ')}.`,
      start: t,
      end: t + words,
      words: ws,
      pauseAfter: i === count - 1 ? null : pause,
    };
    t += words + pause;
    return unit;
  });
}

describe('fallbackHighlights', () => {
  it('returns nothing for no units', () => {
    expect(fallbackHighlights([])).toEqual([]);
  });

  it('cuts at sentence ends, marks them ohne-ki and scores within 0..1', () => {
    const result = fallbackHighlights(speech(40, 8, 2));
    expect(result.length).toBeGreaterThan(0);
    for (const h of result) {
      expect(h.source).toBe('ohne-ki');
      expect(h.score).toBeGreaterThanOrEqual(0);
      expect(h.score).toBeLessThanOrEqual(1);
      expect(h.end).toBeGreaterThan(h.start);
      expect(h.titel.length).toBeLessThanOrEqual(80);
    }
  });

  it('scores the denser section higher', () => {
    const slow = speech(20, 4, 3);
    const dense = speech(20, 10, 0.2, slow[slow.length - 1].end + 5).map((u, i) => ({
      ...u,
      id: `c1.s${i + 21}`,
    }));
    const result = fallbackHighlights([...slow, ...dense]);
    const best = result[0];
    expect(best.start).toBeGreaterThanOrEqual(slow[slow.length - 1].end);
  });
});
