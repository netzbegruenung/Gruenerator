/**
 * What the captions of a sentence show, and how a correction in words becomes
 * `captionFixes`: the person (or the model) names a run of words as shown and
 * what should stand there; unchanged words keep their timing, only changed
 * ones get a fix. A fix text may hold several words, or none (hidden).
 */
import { type VideoAiCaptionFix } from '@gruenerator/contracts';

import { findStutterWords } from './stutter.js';
import { normalizeToken, type TranscriptUnit, type TranscriptWord } from './transcriptUnits.js';

/** `videoAiCaptionFixSchema.text`. */
const MAX_FIX_CHARS = 40;
const PUNCTUATION = /[.,!?;:…]+$/;

export function captionWordText(
  fixes: readonly VideoAiCaptionFix[],
  unitId: string,
  start: number,
  word: string
): string {
  return fixes.find((f) => f.unitId === unitId && Math.abs(f.start - start) < 0.01)?.text ?? word;
}

/** The words the cut plays (stutter dropped), each with what its caption shows. */
function shownWords(unit: TranscriptUnit, fixes: readonly VideoAiCaptionFix[]) {
  const drop = findStutterWords(unit.words);
  return unit.words
    .filter((_, i) => !drop.has(i))
    .map((w) => ({ ...w, text: captionWordText(fixes, unit.id, w.start, w.word) }));
}

/** The sentence as its captions read now. */
export function captionText(unit: TranscriptUnit, fixes: readonly VideoAiCaptionFix[]): string {
  return shownWords(unit, fixes)
    .map((w) => w.text)
    .filter(Boolean)
    .join(' ');
}

/**
 * Below this the transcription guessed. Measured on real clips: names and
 * compounds are what it mishears ("Reisekreis" 0.83, "Queernessin" 0.80), while
 * verbs and short words score as low when they are right ("bekommen" 0.79).
 */
const DOUBT = { noun: 0.85, other: 0.6 };
const LONG_CAPITAL = /^\p{Lu}.{4,}/u;
const MIN_WORD = 4;

function isDoubtful({ word, confidence }: TranscriptWord, opensSentence: boolean): boolean {
  if (confidence === undefined || normalizeToken(word).length < MIN_WORD) return false;
  // Any word is capitalised at the start of a sentence, so the capital says nothing there.
  const noun = !opensSentence && LONG_CAPITAL.test(word);
  return confidence < (noun ? DOUBT.noun : DOUBT.other);
}

/**
 * Positions in `captionText(…).split(' ')` that show a word as heard although the
 * transcription was not sure of it. Positions, because a word can come twice.
 */
export function doubtfulWords(unit: TranscriptUnit, fixes: readonly VideoAiCaptionFix[]): number[] {
  const doubtful: number[] = [];
  let position = 0;
  for (const w of shownWords(unit, fixes)) {
    if (w.text === '') continue;
    if (w.text === w.word && isDoubtful(w, position === 0)) doubtful.push(position);
    // A fix may show several words for one.
    position += w.text.split(' ').length;
  }
  return doubtful;
}

interface Token {
  text: string;
  /** Index of the word that shows it. */
  slot: number;
}

const split = (text: string): string[] => text.split(/\s+/).filter(Boolean);

/** First and last token index of every run that reads like `from`. */
function findRuns(tokens: readonly Token[], from: string): [number, number][] {
  const wanted = split(from).map(normalizeToken).join('');
  if (wanted === '') return [];
  const norm = tokens.map((t) => normalizeToken(t.text));
  const runs: [number, number][] = [];
  norm.forEach((first, i) => {
    if (first === '') return;
    let joined = '';
    for (let j = i; j < norm.length && joined.length < wanted.length; j++) {
      joined += norm[j];
      if (joined === wanted) runs.push([i, j]);
    }
  });
  return runs;
}

/** Longest common subsequence of the words as said: [old, new] index pairs. */
function anchors(before: readonly string[], after: readonly string[]): [number, number][] {
  const a = before.map(normalizeToken);
  const b = after.map(normalizeToken);
  const length = a.map(() => new Array<number>(b.length).fill(0));
  const at = (i: number, j: number): number => length[i]?.[j] ?? 0;
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      length[i][j] = a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) pairs.push([i++, j++]);
    else if (at(i + 1, j) >= at(i, j + 1)) i++;
    else j++;
  }
  return pairs;
}

/**
 * The slot of every new word. Words between two unchanged ones take the old
 * words' slots one by one; extra ones stay on the last of them, or join the
 * word before where nothing old stood.
 */
function placeWords(
  old: readonly Token[],
  words: readonly string[],
  pairs: readonly [number, number][]
): number[] {
  const slots: number[] = [];
  let i = 0;
  let j = 0;
  for (const [oi, nj] of [...pairs, [old.length, words.length] as [number, number]]) {
    for (let k = j; k < nj; k++) {
      const gap = oi - i;
      slots[k] = gap > 0 ? old[i + Math.min(k - j, gap - 1)].slot : (old[i - 1] ?? old[oi]).slot;
    }
    if (nj < words.length) slots[nj] = old[oi].slot;
    i = oi + 1;
    j = nj + 1;
  }
  return slots;
}

/** Moves words to the next or previous slot until every slot fits; false if it cannot. */
function fit(texts: string[][]): boolean {
  const tooLong = (words: string[]) => words.join(' ').length > MAX_FIX_CHARS;
  for (let i = 0; i < texts.length - 1; i++) {
    while (tooLong(texts[i]) && texts[i].length > 1) texts[i + 1].unshift(texts[i].pop()!);
  }
  for (let i = texts.length - 1; i > 0; i--) {
    while (tooLong(texts[i]) && texts[i].length > 1) texts[i - 1].push(texts[i].shift()!);
  }
  return !texts.some(tooLong);
}

export type CorrectionResult =
  { ok: true; fixes: VideoAiCaptionFix[] } | { ok: false; error: string };

export function correctCaption(
  unit: TranscriptUnit,
  fixes: readonly VideoAiCaptionFix[],
  from: string,
  to: string
): CorrectionResult {
  const words = shownWords(unit, fixes);
  const tokens: Token[] = words.flatMap((w, slot) => split(w.text).map((text) => ({ text, slot })));
  const runs = findRuns(tokens, from);
  if (runs.length !== 1) {
    return {
      ok: false,
      error:
        runs.length === 0
          ? `„${from}“ steht so nicht im Untertitel „${captionText(unit, fixes)}“.`
          : `„${from}“ steht mehrmals im Untertitel. Nimm ein Wort davor oder danach dazu.`,
    };
  }
  const [start, end] = runs[0];
  const firstSlot = tokens[start].slot;
  const lastSlot = tokens[end].slot;
  // Whole words only: what else a touched slot shows stays as it is.
  const old = tokens.filter((t) => t.slot >= firstSlot && t.slot <= lastSlot);
  const offset = tokens.indexOf(old[0]);
  const next = [
    ...old.slice(0, start - offset).map((t) => t.text),
    ...split(to),
    ...old.slice(end - offset + 1).map((t) => t.text),
  ];
  const pairs = anchors(
    old.map((t) => t.text),
    next
  );
  // A `from` without punctuation says nothing about it: what is shown stays.
  if (!/[.,!?;:…]/.test(from)) {
    const last: [number, number] = [end - offset, next.length - (old.length - (end - offset))];
    for (const [i, j] of [...pairs, last]) {
      const mark = PUNCTUATION.exec(old[i].text)?.[0];
      if (mark && !PUNCTUATION.test(next[j])) next[j] += mark;
    }
  }

  const texts: string[][] = Array.from({ length: lastSlot - firstSlot + 1 }, () => []);
  placeWords(old, next, pairs).forEach((slot, k) => texts[slot - firstSlot].push(next[k]));
  if (!fit(texts)) {
    return {
      ok: false,
      error: `„${to}“ ist zu lang für diese Stelle (höchstens ${MAX_FIX_CHARS} Zeichen je Wort).`,
    };
  }

  let result = [...fixes];
  texts.forEach((parts, i) => {
    const word = words[firstSlot + i];
    const text = parts.join(' ');
    if (text === word.text) return;
    result = result.filter((f) => !(f.unitId === unit.id && Math.abs(f.start - word.start) < 0.01));
    if (text !== word.word) result.push({ unitId: unit.id, start: word.start, text });
  });
  return { ok: true, fixes: result };
}
