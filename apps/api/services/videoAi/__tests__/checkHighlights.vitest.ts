import { VIDEO_AI_LIMITS } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import {
  checkHighlights,
  dedupe,
  dropTrailingQuestion,
  fitDuration,
  isChairAnnouncement,
  profileFor,
  selectFinal,
  snapToSentences,
  type RangedCandidate,
} from '../highlights/checkHighlights.js';
import { type HighlightCandidate } from '../highlights/findHighlights.js';
import { type TranscriptUnit } from '../transcriptUnits.js';

/** One unit per entry, `seconds` long each, ids s1..sN. */
function makeUnits(texts: string[], seconds = 5): TranscriptUnit[] {
  return texts.map((text, i) => ({
    id: `c1.s${i + 1}`,
    clipId: 'c1',
    text,
    start: i * seconds,
    end: (i + 1) * seconds,
    words: [],
    pauseAfter: null,
  }));
}

const sentences = (n: number) => Array.from({ length: n }, (_, i) => `Satz ${i + 1}.`);

function cand(from: number, to: number, score = 0.8): HighlightCandidate {
  return {
    fromUnit: `c1.s${from}`,
    toUnit: `c1.s${to}`,
    titel: 'T',
    grund: 'G',
    score,
    bewertung: null,
  };
}

function ranged(from: number, to: number, score: number, secPerUnit = 5): RangedCandidate {
  return { ...cand(from, to, score), start: (from - 1) * secPerUnit, end: to * secPerUnit };
}

describe('profileFor', () => {
  it('switches tiers at 8 and 30 minutes', () => {
    expect(profileFor(479)).toMatchObject({
      minClipSeconds: 10,
      maxClipSeconds: 150,
      minCount: 2,
      maxCount: 6,
    });
    expect(profileFor(480)).toMatchObject({ minClipSeconds: 45, minCount: 3, maxCount: 10 });
    expect(profileFor(1799).minClipSeconds).toBe(45);
    expect(profileFor(1800)).toMatchObject({ minClipSeconds: 90, minCount: 3, maxCount: 12 });
  });

  it('caps the maximum length at maxTargetSeconds + 60', () => {
    const hard = VIDEO_AI_LIMITS.maxTargetSeconds + 60;
    expect(profileFor(1000).maxClipSeconds).toBe(hard);
    expect(profileFor(5000).maxClipSeconds).toBe(hard);
    expect(profileFor(100).maxClipSeconds).toBe(150);
  });

  it('scales the count with hours: max(12, 16 per hour)', () => {
    expect(profileFor(3 * 3600).maxCount).toBe(48);
    expect(profileFor(3600).maxCount).toBe(16);
    expect(profileFor(1800).maxCount).toBe(12);
  });
});

describe('isChairAnnouncement', () => {
  it.each([
    'Das Wort hat jetzt Frau Müller.',
    'Ich erteile das Wort dem Kollegen Meier.',
    'Zu Wort gemeldet ist Herr Schmidt.',
    'Nächster Redner ist Herr Schmidt.',
    'Nächste Rednerin ist Frau Schmidt.',
    'Vielen Dank, als Nächstes spricht Frau Huber.',
  ])('detects %s', (text) => {
    expect(isChairAnnouncement(text)).toBe(true);
  });

  it('detects an announcement after a "Vielen Dank." prefix', () => {
    expect(isChairAnnouncement('Vielen Dank. Das Wort hat Frau Huber.')).toBe(true);
  });

  it('ignores announcement phrases in the middle of a unit', () => {
    expect(
      isChairAnnouncement('Deshalb bitte ich Sie und rufe Punkt 3 des Antrags in Erinnerung.')
    ).toBe(false);
    expect(isChairAnnouncement('Wir sagen: Das Wort hat Macht.')).toBe(false);
  });

  it('ignores normal speech', () => {
    expect(isChairAnnouncement('Das Wort Freiheit hat viele Bedeutungen.')).toBe(false);
    expect(isChairAnnouncement('Wir brauchen mehr Busse.')).toBe(false);
  });
});

describe('snapToSentences', () => {
  it('moves the start back to a sentence start and the end forward to a sentence end', () => {
    const units = makeUnits([
      'Davor.',
      'Und dann',
      'ging es weiter',
      'bis hier',
      'zum Schluss.',
      'Danach.',
    ]);
    const out = snapToSentences(cand(3, 4), units);
    expect(out).toMatchObject({ fromUnit: 'c1.s2', toUnit: 'c1.s5', start: 5, end: 25 });
  });

  it('does not move further than 20 s back / 25 s forward', () => {
    const texts = ['Ende.', ...Array.from({ length: 12 }, () => 'ohne Punkt'), 'Satz.'];
    const units = makeUnits(texts);
    const out = snapToSentences(cand(8, 8), units);
    expect(out).toMatchObject({ fromUnit: 'c1.s8', toUnit: 'c1.s8' });
  });

  it('falls back to the last sentence end before `to` when none is within 25 s', () => {
    const texts = ['Eins.', 'Zwei.', 'Drei', ...Array.from({ length: 8 }, () => 'ohne Punkt')];
    const units = makeUnits(texts);
    // s3..s6 has no sentence end within 25 s after s6; s2 ends a sentence, range keeps >= 5 s
    expect(snapToSentences(cand(1, 6), units, 5)).toMatchObject({ toUnit: 'c1.s2', end: 10 });
    // too short after falling back: the end stays
    expect(snapToSentences(cand(1, 6), units, 30)).toMatchObject({ toUnit: 'c1.s6' });
  });

  it('falls back to a sentence start at or after `from` when none is within 20 s', () => {
    const texts = [
      ...Array.from({ length: 8 }, () => 'ohne Punkt'),
      'Ende des Satzes.',
      'Neuer Satz.',
      'Noch einer.',
    ];
    const units = makeUnits(texts);
    // from = s6: back-scan hits 20 s before a sentence end; first sentence start after from is s10
    expect(snapToSentences(cand(6, 11), units, 5)).toMatchObject({ fromUnit: 'c1.s10' });
    expect(snapToSentences(cand(6, 11), units, 30)).toMatchObject({ fromUnit: 'c1.s6' });
  });

  it('rejects backwards ranges and unknown units', () => {
    const units = makeUnits(sentences(5));
    expect(snapToSentences(cand(4, 2), units)).toBeNull();
    expect(snapToSentences({ ...cand(1, 2), fromUnit: 'c9.s1' }, units)).toBeNull();
  });

  it('ends a range before a chair announcement', () => {
    const units = makeUnits([
      'Erster Satz.',
      'Zweiter Satz.',
      'Das Wort hat jetzt Herr X.',
      'Dritter.',
    ]);
    expect(snapToSentences(cand(1, 4), units)).toMatchObject({ toUnit: 'c1.s2', end: 10 });
  });

  it('does not extend over a chair announcement', () => {
    const units = makeUnits(['Satz ohne Ende', 'Nächste Rednerin ist Frau X.', 'Weiter.']);
    expect(snapToSentences(cand(1, 1), units)).toMatchObject({ toUnit: 'c1.s1' });
  });

  it('skips a chair announcement at the start', () => {
    const units = makeUnits(['Ich erteile das Wort Herrn X.', 'Danke.', 'Nun zur Sache.']);
    expect(snapToSentences(cand(1, 3), units)).toMatchObject({ fromUnit: 'c1.s2' });
  });
});

describe('dropTrailingQuestion', () => {
  it('pulls the end before a question to the next person (Review Focus 1)', () => {
    const units = makeUnits([
      'Wir haben viel erreicht.',
      'Das Geld ist da.',
      'Wie sehen Sie das, Frau Meier?',
      'Und Sie, Herr X?',
    ]);
    const out = dropTrailingQuestion(ranged(1, 4, 0.9), units);
    expect(out).toMatchObject({ toUnit: 'c1.s2', end: 10 });
  });

  it('keeps a question that has 12 s of answer after it', () => {
    const units = makeUnits(['Frage?', 'Antwort eins.', 'Antwort zwei.', 'Antwort drei.']);
    expect(dropTrailingQuestion(ranged(1, 4, 0.9), units)).toMatchObject({ toUnit: 'c1.s4' });
  });

  it('keeps a question older than 20 s before the end', () => {
    const units = makeUnits(['Frage?', ...sentences(5)]);
    expect(dropTrailingQuestion(ranged(1, 6, 0.9), units)).toMatchObject({ toUnit: 'c1.s6' });
  });

  it('returns null when only the question is left', () => {
    const units = makeUnits(['Wer ist dran?']);
    expect(dropTrailingQuestion(ranged(1, 1, 0.9), units)).toBeNull();
  });
});

describe('fitDuration', () => {
  const profile = profileFor(600); // 45-240 s

  it('trims an over-long range to the last sentence end within the maximum', () => {
    const units = makeUnits(sentences(100));
    const out = fitDuration(ranged(1, 70, 0.9), units, profile);
    expect(out).toMatchObject({ toUnit: 'c1.s48', end: 240 });
  });

  it('drops a range that is too short after trimming', () => {
    const units = makeUnits(sentences(100));
    expect(fitDuration(ranged(1, 70, 0.9), units, { ...profile, minClipSeconds: 300 })).toBeNull();
  });
});

describe('dedupe', () => {
  it('keeps the higher score of overlapping ranges (s100-105 vs s102-108)', () => {
    const a = ranged(100, 105, 0.8);
    const b = ranged(102, 108, 0.9);
    expect(dedupe([a, b])).toEqual([b]);
  });

  it('drops a nested range of lower score and a nested one of higher score', () => {
    const outer = ranged(1, 20, 0.8);
    const inner = ranged(5, 8, 0.6);
    expect(dedupe([outer, inner])).toEqual([outer]);
    const better = ranged(5, 8, 0.95);
    expect(dedupe([outer, better])).toEqual([better]);
  });

  it('keeps ranges that overlap by at most half of the shorter one', () => {
    const a = ranged(1, 10, 0.8);
    const b = ranged(8, 20, 0.7); // 3 units shared, shorter = 9 units -> 1/3
    expect(dedupe([a, b])).toHaveLength(2);
  });
});

describe('selectFinal', () => {
  const profile = profileFor(600); // 45-240 s, 3..10
  const clip = (i: number, score: number): RangedCandidate => ({
    ...cand(i, i, score),
    start: i * 1000,
    end: i * 1000 + 60,
  });

  it('keeps score >= 0.7 and sorts by score', () => {
    const out = selectFinal(
      [clip(1, 0.7), clip(2, 0.95), clip(3, 0.8), clip(4, 0.9), clip(5, 0.4)],
      profile
    );
    expect(out.map((c) => c.score)).toEqual([0.95, 0.9, 0.8, 0.7]);
  });

  it('fills up from below the threshold to the profile minimum', () => {
    const out = selectFinal([clip(1, 0.9), clip(2, 0.5), clip(3, 0.6), clip(4, 0.3)], profile);
    expect(out.map((c) => c.score)).toEqual([0.9, 0.6, 0.5]);
  });

  it('caps at the profile maximum', () => {
    const many = Array.from({ length: 15 }, (_, i) => clip(i + 1, 0.9));
    expect(selectFinal(many, profile)).toHaveLength(10);
  });

  it('drops ranges outside the duration limits', () => {
    const tooShort = { ...clip(1, 0.9), end: 1000 + 20 };
    const hard = VIDEO_AI_LIMITS.maxTargetSeconds + 60;
    const tooLong = { ...clip(2, 0.9), end: 2000 + hard + 1 };
    const ok = { ...clip(3, 0.9), end: 3000 + hard };
    expect(selectFinal([tooShort, tooLong, ok], profile)).toEqual([ok]);
  });
});

describe('checkHighlights', () => {
  it('composes snapping, question trimming, dedupe and selection, with stable ids', () => {
    // 20 units x 5 s = 100 s: short tier (10-150 s)
    const texts = sentences(20);
    texts[11] = 'Und Sie, Herr X?';
    const units = makeUnits(texts);
    const input = [cand(1, 12, 0.9), cand(2, 8, 0.8), cand(14, 19, 0.75), cand(18, 5, 0.99)];

    const out = checkHighlights(input, units, { source: 'ki' });
    expect(out.map((h) => [h.fromUnit, h.toUnit])).toEqual([
      ['c1.s1', 'c1.s11'],
      ['c1.s14', 'c1.s19'],
    ]);
    for (const h of out) {
      expect(h.start).toBeLessThan(h.end);
      expect(h.id.length).toBeLessThanOrEqual(40);
      expect(h.childProjectId).toBeNull();
      expect(h.source).toBe('ki');
    }
    expect(checkHighlights(input, units, { source: 'ki' }).map((h) => h.id)).toEqual(
      out.map((h) => h.id)
    );
  });

  it('never produces a backwards range', () => {
    const units = makeUnits(sentences(30));
    const out = checkHighlights([cand(20, 3, 0.99), cand(1, 12, 0.8)], units, {
      source: 'ohne-ki',
    });
    expect(out).toHaveLength(1);
    expect(out[0].source).toBe('ohne-ki');
  });

  it('ends a highlight before a chair announcement', () => {
    const texts = sentences(20);
    texts[9] = 'Das Wort hat jetzt Frau Huber.';
    const out = checkHighlights([cand(1, 18, 0.9)], makeUnits(texts), { source: 'ki' });
    expect(out[0].toUnit).toBe('c1.s9');
  });

  it('trims a 6-minute candidate in a 3 h source to a sentence end', () => {
    const units = makeUnits(sentences(2160)); // 10800 s
    const max = profileFor(10800).maxClipSeconds;
    const out = checkHighlights([cand(1, 72, 0.9)], units, { source: 'ki' });
    expect(out).toHaveLength(1);
    expect(out[0].end - out[0].start).toBeLessThanOrEqual(max);
    expect(out[0]).toMatchObject({ fromUnit: 'c1.s1', toUnit: 'c1.s48', end: 240 });
  });

  it('keeps a fitting clip when a long range contains a shorter one', () => {
    const units = makeUnits(sentences(400)); // 2000 s: long tier, 90-240 s
    const out = checkHighlights([cand(1, 96, 0.9), cand(10, 33, 0.8)], units, { source: 'ki' });
    expect(out).toHaveLength(1);
    expect(out[0].end - out[0].start).toBeLessThanOrEqual(240);
  });

  it('returns nothing without units', () => {
    expect(checkHighlights([cand(1, 2)], [], { source: 'ki' })).toEqual([]);
  });
});
