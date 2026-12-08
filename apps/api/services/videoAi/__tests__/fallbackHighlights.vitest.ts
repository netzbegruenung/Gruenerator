import { describe, expect, it } from 'vitest';

import { HARD_MAX_SECONDS } from '../highlights/checkHighlights.js';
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
    const gap = slow[slow.length - 1].end;
    const denseHits = result.filter((h) => h.start >= gap);
    const slowHits = result.filter((h) => h.end <= gap);
    expect(denseHits.length).toBeGreaterThan(0);
    // Slow sections only show up when filling to the minimum count; they never outscore dense ones.
    for (const slowHit of slowHits) {
      expect(Math.min(...denseHits.map((h) => h.score))).toBeGreaterThan(slowHit.score);
    }
    expect(Math.max(...denseHits.map((h) => h.score))).toBe(1);
    expect(result[0].score).toBe(Math.max(...result.map((h) => h.score)));
  });

  it('breaks at a pause of 1.5 s even without a sentence end', () => {
    // 40 s of speech, then a 2 s pause, then 40 s more; no punctuation anywhere.
    const units = speech(10, 8, 0.1).map((u) => ({ ...u, text: u.text.replace('.', '') }));
    units[4] = { ...units[4], pauseAfter: 2 };
    const result = fallbackHighlights(units);
    const boundary = units[4].end;
    expect(result.length).toBeGreaterThan(1);
    expect(result.some((h) => h.end === boundary)).toBe(true);
    expect(result.every((h) => !(h.start < boundary && h.end > boundary))).toBe(true);
  });

  it('breaks at a chair announcement and keeps it out of every section', () => {
    const units = speech(21, 8, 0.1);
    units[10] = { ...units[10], text: 'Das Wort hat Frau Müller.' };
    const result = fallbackHighlights(units);
    expect(result.length).toBeGreaterThan(1);
    for (const h of result) {
      expect(h.start < units[10].start && h.end > units[10].start).toBe(false);
    }
    expect(result.some((h) => h.end <= units[10].start)).toBe(true);
    expect(result.some((h) => h.start >= units[10].end)).toBe(true);
  });

  it('never proposes a section longer than the hard maximum', () => {
    const result = fallbackHighlights(speech(400, 10, 0.1));
    expect(result.length).toBeGreaterThan(0);
    for (const h of result) expect(h.end - h.start).toBeLessThanOrEqual(HARD_MAX_SECONDS);
  });
});
