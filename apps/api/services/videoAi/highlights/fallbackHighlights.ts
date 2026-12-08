/**
 * Highlights without a model: when the search model fails, the long video is
 * cut into sections at pauses of 1.5 s or more and at sentence ends, each
 * scored by speech density (words per second, normalised to 0..1). The result
 * runs through the same checks as the model's proposals and is marked
 * `ohne-ki`, so the person sees it was not chosen by the model.
 */
import { type VideoAiHighlight } from '@gruenerator/contracts';

import { type TranscriptUnit } from '../transcriptUnits.js';

import { checkHighlights, isChairAnnouncement, profileFor } from './checkHighlights.js';
import { type HighlightCandidate } from './findHighlights.js';

export const FALLBACK_PAUSE_SECONDS = 1.5;
const SENTENCE_END = /[.?!…]["“”»«']?\s*$/;
const TITLE_WORDS = 8;

function isBreak(unit: TranscriptUnit): boolean {
  return (
    unit.pauseAfter === null ||
    unit.pauseAfter >= FALLBACK_PAUSE_SECONDS ||
    SENTENCE_END.test(unit.text)
  );
}

export function fallbackHighlights(units: readonly TranscriptUnit[]): VideoAiHighlight[] {
  if (units.length === 0) return [];
  let total = 0;
  for (const u of units) if (u.end > total) total = u.end;
  const profile = profileFor(total);

  const sections: { from: number; to: number; density: number }[] = [];
  const close = (from: number, to: number, words: number) => {
    // One recording only (highlights take a single clip), so unit times are one timeline.
    const length = units[to].end - units[from].start;
    if (length > 0) sections.push({ from, to, density: words / length });
  };
  let from = 0;
  let words = 0;
  for (const [i, unit] of units.entries()) {
    if (isChairAnnouncement(unit.text)) {
      // Hard boundary: the call ends the section before it and belongs to none.
      if (i > from) close(from, i - 1, words);
      from = i + 1;
      words = 0;
      continue;
    }
    words += unit.words.length;
    const length = unit.end - units[from].start;
    const last = i === units.length - 1;
    if (last || (isBreak(unit) && length >= profile.targetMinSeconds)) {
      close(from, i, words);
      from = i + 1;
      words = 0;
    }
  }

  const top = Math.max(0, ...sections.map((s) => s.density));
  const candidates: HighlightCandidate[] = sections.map((s) => {
    const text = units
      .slice(s.from, s.to + 1)
      .map((u) => u.text)
      .join(' ');
    return {
      fromUnit: units[s.from].id,
      toUnit: units[s.to].id,
      titel: text.split(/\s+/).slice(0, TITLE_WORDS).join(' ').slice(0, 80),
      grund: `Viel gesprochen: ${s.density.toFixed(1).replace('.', ',')} Wörter pro Sekunde.`,
      score: top > 0 ? s.density / top : 0,
      bewertung: null,
    };
  });
  return checkHighlights(candidates, units, { source: 'ohne-ki' });
}
