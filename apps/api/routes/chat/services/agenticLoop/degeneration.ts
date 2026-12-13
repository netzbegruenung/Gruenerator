/**
 * Repetition-degeneration detection for streamed answers.
 *
 * The failure this guards (live 12.08.2026, thread 9fe10328): Mistral Medium on
 * the unified loop wrote a correct answer, failed to emit EOS and then streamed
 * 32.826 chars of "Ende. Fertig. Danke! 😊", smiley runs and digit cycles for
 * 263 seconds — until the PROVIDER's own output cap fired (`finishReason=length`).
 * The answer paths deliberately set no maxOutputTokens (PR #2002), so nothing on
 * our side bounded it, and unified mode streams live: the user watched all of it.
 *
 * Detection is two cheap, complementary metrics over the TAIL of the
 * accumulated text — degeneration is a property of how the text continues, not
 * of what it opened with:
 *
 *  1. WORD DIVERSITY: distinct/total words in the last {@link DEGEN_WINDOW}
 *     chars. Looping prose keeps drawing from a tiny vocabulary even when the
 *     phrase order is shuffled ("Fertig. --- Ende. --- Danke!" permutations),
 *     which shingle- or exact-repeat checks miss. German prose measures ≥ 0.5,
 *     the observed spam ≤ 0.1.
 *  2. SHORT-PERIOD SELF-SIMILARITY: fraction of chars in the last
 *     {@link PERIODIC_TAIL} equal to the char one period earlier, best period
 *     ≤ {@link MAX_PERIOD}. Catches character-level loops the word metric
 *     cannot see because they tokenize to one giant "word" (":-):-):-)",
 *     "1234567890…", "E---F---E---F").
 *
 * False-positive stance, corrected by a live miss: the word floor (0.16) sits
 * far under real prose, and the periodicity check needs 600 chars of near-
 * perfect repetition. The original claim here — that nothing legitimate is that
 * repetitive for that long — was wrong. A markdown table with empty cells is,
 * and it truncated a healthy answer in production within a day. Hence
 * {@link isStructuralScaffolding} in front of both metrics: they measure
 * repetition and cannot, by construction, tell it apart from layout.
 *
 * The cost of a false hit is NOT small, which is why that gate matters: split
 * mode runs its one silent validation retry, but unified mode simply keeps the
 * prefix — an answer cut mid-table, shipped as if finished.
 *
 * Two decisions follow from that cost, and they are the reason this module is
 * allowed to exist at all:
 *
 *  - It stays SILENT until {@link DEGEN_MIN_LENGTH} (8.000 chars), far past
 *    where detection alone would work. Below that the loop is cheap and the
 *    false hit is not. Two exceptions, both with no prose to amputate: a tail
 *    with no letters in it ({@link LOW_INFO_MIN_LENGTH}), and the same closing
 *    offer made again and again (`repeatedOfferEnd`).
 *  - When it does cut, it SAYS SO — {@link DEGENERATION_NOTICE} rides along
 *    with the kept prefix. That is what turns a wrong call from silent
 *    corruption into a visible, re-runnable failure.
 */

import { FIRST_PERSON_OFFER_RE, sentences } from '../offerPhrasing.js';

/** Sentinel finishReason for a stream we aborted because it degenerated.
 *  Distinct from 'length' so the split retry can name the actual problem. */
export const DEGENERATE_FINISH_REASON = 'degenerate';

/**
 * What the user sees when we cut a stream. Appended to the kept prefix, never
 * shown alone.
 *
 * The point is not politeness. Silently trimming makes a false hit
 * indistinguishable from a model that simply finished — live 12.08.2026 the
 * first reading of the truncated answer was "das Modell hat früh aufgehört",
 * and the missing half was only found by reading the server log. A cut that
 * announces itself turns that into an obvious, re-runnable failure, which is
 * the only reason the guard may err at all.
 *
 * Shown only when {@link cutLostContent} says the cut took something with it.
 * A cut that removed nothing but dashes leaves a COMPLETE answer, and telling
 * its reader it "may be incomplete" is simply false.
 */
export const DEGENERATION_NOTICE =
  '_Hinweis: Die Antwort wurde an dieser Stelle abgebrochen, weil sich das Modell zu wiederholen begann. Was darüber steht, kann unvollständig sein — frage gern noch einmal nach._';

/** Don't judge anything before this much text — short answers are never
 *  degenerate, and the window needs material to measure.
 *
 *  Deliberately far above what detection alone would need (3.000 sufficed).
 *  The two errors are not symmetric: an undetected loop is VISIBLE nonsense the
 *  user re-runs, a false hit silently amputates a good answer that then reads
 *  as finished. So the guard only speaks where the damage is already large.
 *  Both live cases fit that line — the healthy answer it truncated ran 6.020
 *  chars total and is now never judged, while the loops it exists for were
 *  32.826 and 45.711 chars and still are.
 *
 *  MUST stay well above SHORT_ANSWER_MAX_CHARS (loopEngine's gate hold, 200):
 *  the split path's degenerate-replace logic assumes the gated emitter is
 *  already OPEN whenever the guard fires — i.e. the client has seen the spam
 *  and a `completion` replace is the right cleanup. A detection threshold
 *  below the gate hold would silently change that calculus. */
export const DEGEN_MIN_LENGTH = 8000;
/** Re-check cadence (chars grown since the last check).
 *
 *  Unified mode streams live, so this stride is literally how much junk the
 *  user watches before the guard speaks. Live 13.08.2026 13:46 that was 2.149
 *  chars of `---. ---. ---.` — roughly 18 seconds of dashes, correctly cut
 *  afterwards but seen. The periodicity metric needs {@link PERIODIC_TAIL}
 *  chars of evidence, so ~600 is the floor no cadence can beat; halving the
 *  stride takes the avoidable half off. A check costs one pass over 2.000
 *  chars plus ≤ 60 passes over 600 — nothing next to a token round-trip. */
export const DEGEN_CHECK_STRIDE = 250;
/** Tail window the word-diversity metric judges. */
export const DEGEN_WINDOW = 2000;

const MIN_WORDS = 80;
const WORD_DIVERSITY_FLOOR = 0.16;

const PERIODIC_TAIL = 600;
const MAX_PERIOD = 60;
const SELF_SIMILARITY_FLOOR = 0.9;

/** A token made ONLY of table/rule punctuation — `|`, `---`, `:---:`. */
const SCAFFOLD_TOKEN = /^[|\-:+_=]+$/;

/** Words, with layout punctuation dropped.
 *
 *  Without the filter a markdown table reads as a two-word vocabulary (`|` and
 *  `-`) repeated hundreds of times, which is exactly the signature this module
 *  hunts — the diversity metric cannot then tell a table from a loop. Dropping
 *  them leaves the CELLS, which is what the metric is supposed to judge. */
function words(sample: string): string[] {
  return sample.split(/\s+/).filter((w) => w.length > 0 && !SCAFFOLD_TOKEN.test(w));
}

/** Distinct/total words. 1 (healthy) when there is too little to judge. */
function wordDiversity(sample: string, minWords: number): number {
  const w = words(sample);
  if (w.length < minWords) return 1;
  return new Set(w).size / w.length;
}

/** Highest fraction of chars equal to the char `period` positions earlier,
 *  over periods 1..MAX_PERIOD, measured on the sample's tail. ~1 for a short
 *  pattern repeated verbatim. 0 when there is too little material to judge. */
function selfSimilarity(sample: string): number {
  const tail = sample.slice(-PERIODIC_TAIL);
  if (tail.length < 200) return 0;
  // Gated on the TAIL this metric actually judges, not on the caller's window.
  // The two scopes used to disagree, and the disagreement was visible in
  // production: `isDegenerateSample` asked about scaffolding over 2.000 chars,
  // so a window of prose plus a trailing table divider passed — and then fired
  // HERE on the divider alone. `findDegenerationCut` judges 600-char windows,
  // called the same divider layout, and cut nothing. Live 13.08.2026 13:24:
  // detected after 16.034 chars, kept 16.034. An alarm with no effect.
  if (isStructuralScaffolding(tail)) return 0;
  let best = 0;
  for (let period = 1; period <= MAX_PERIOD; period++) {
    let matches = 0;
    for (let i = period; i < tail.length; i++) {
      if (tail.charCodeAt(i) === tail.charCodeAt(i - period)) matches++;
    }
    const ratio = matches / (tail.length - period);
    if (ratio > best) best = ratio;
    if (best >= SELF_SIMILARITY_FLOOR) break;
  }
  return best;
}

/** Characters a markdown table, a rule or a horizontal divider is BUILT from —
 *  as opposed to what it says. */
const SCAFFOLD_CHARS = /[|\-:+_=\s]/g;
/** Below this share of non-scaffold characters, a window carries no text. */
const SCAFFOLD_SUBSTANCE_FLOOR = 0.15;

/**
 * Whether a window is layout, not language.
 *
 * A wide markdown table with empty cells emits runs like `| - | - | - | - |`,
 * and BOTH metrics read that as a loop: the periodicity check sees a near-
 * perfect period of 4, and the word metric counts `-` and `|` as words of which
 * there are exactly two distinct. Live 12.08.2026 12:26:44 that truncated a
 * healthy 6.020-char answer at 2.820 chars, mid-table — the guard did more
 * damage than the failure it was built for.
 *
 * Strip the scaffolding and ask what is left. Table skeletons leave nothing;
 * the spam this guard exists for keeps its substance — `1234567890…` is all
 * digits, `:-)` keeps its parens, `Ende. Fertig. 😊` keeps its letters.
 *
 * The knowing trade: a run made up ONLY of the scaffold set is now invisible
 * here — not just dashes but `|`, `:`, `+`, `_`, `=` and whitespace, so a flood
 * of `:::::` or `+++++` hides just as well. Catching those is the long-range
 * repetition detector's job, and a blind spot of that exact shape beats
 * shredding every table we ever print.
 */
export function isStructuralScaffolding(sample: string): boolean {
  if (sample.length === 0) return false;
  const substance = sample.replace(SCAFFOLD_CHARS, '').length;
  return substance / sample.length < SCAFFOLD_SUBSTANCE_FLOOR;
}

// ── Letterless runs ──────────────────────────────────────────────────────────
//
// The failure both metrics above are blind to (live 27.10.2026): the answer
// dissolved into thousands of shuffled emoji (🎉🎁🎈🎂), in a local repro into ZWJ
// family sequences (👨‍👩‍👧‍👦 — 11 UTF-16 units each). Without whitespace a run is ONE
// "word", so the diversity metric reports healthy; shuffling defeats the
// periodicity metric (~0.62 on 2-unit emoji), and ZWJ cycles have periods past
// MAX_PERIOD anyway. The guard fired at 8.002 chars on something else and still
// kept 2.739 chars ending in emoji. So this check counts GRAPHEMES, not code
// units, and asks the one question shuffling cannot hide: is there any language
// in here at all?

const graphemeSegmenter = new Intl.Segmenter('de', { granularity: 'grapheme' });
/** A grapheme that carries language: any letter or digit. */
const LETTER_OR_DIGIT = /\p{L}|\p{N}/u;
/** Non-whitespace graphemes a window needs before its letter share is judged… */
const LOW_INFO_MIN_GRAPHEMES = 300;
/** …or this many non-whitespace UTF-16 units. The check judges a
 *  {@link DEGEN_WINDOW}-unit tail, and 2.000 units of 11-unit ZWJ emoji are
 *  only ~180 graphemes: with the grapheme floor alone the live repro (👨‍👩‍👧‍👦…)
 *  never fired at all. A thousand units is ample material either way. */
const LOW_INFO_MIN_UNITS = 1000;
/** Below this share of letter/digit graphemes, a window says nothing. Prose
 *  with emoji sprinkled in sits near 1. */
const LOW_INFO_LETTER_FLOOR = 0.1;
/** The letterless check speaks from here on, not from {@link DEGEN_MIN_LENGTH}.
 *  The 8.000-char wait exists because a false hit amputates good prose; a
 *  window with under 10% letters has no prose to amputate, and every stride
 *  of waiting is junk the user watches. */
export const LOW_INFO_MIN_LENGTH = 1500;

// ── Tiny-vocabulary loop ─────────────────────────────────────────────────────
//
// Live 13.12.2026 (#6568): after a successful sharepic call Gemma 4 streamed
// "own lols own lols …" — two words, perfectly periodic — and the user watched
// ~8.000 chars of it, because everything with letters waits for
// {@link DEGEN_MIN_LENGTH}. That wait protects PROSE from a false cut; a run of
// 100+ words drawn from at most {@link TINY_VOCAB_MAX_DISTINCT} different ones
// AND repeating with a short period is not prose. No German sentence of 100
// words has four distinct words, and the periodicity gate keeps out the one
// legitimate lookalike: a yes/no matrix is not period-perfect, and any table
// (`|`) is excluded outright.

/** Last chars judged by the tiny-vocabulary check. */
const TINY_VOCAB_TAIL = 1000;
const TINY_VOCAB_MIN_WORDS = 100;
const TINY_VOCAB_MAX_DISTINCT = 4;

/** Whether the tail is a perfectly periodic loop over a handful of words. Safe
 *  below {@link DEGEN_MIN_LENGTH}: nothing readable is in that tail to amputate. */
export function isTinyVocabularyLoop(text: string): boolean {
  const tail = text.slice(-TINY_VOCAB_TAIL);
  if (tail.length < TINY_VOCAB_TAIL || tail.includes('|')) return false;
  // The window's edges cut words in half; a fragment would count as one more word.
  const w = words(tail).slice(1, -1).map(normalizeWord);
  if (w.length < TINY_VOCAB_MIN_WORDS) return false;
  if (new Set(w).size > TINY_VOCAB_MAX_DISTINCT) return false;
  return selfSimilarity(tail) >= SELF_SIMILARITY_FLOOR;
}

const normalizeWord = (x: string): string => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Where the loop starts: the earliest token of the unbroken run, ending at the
 *  text's end, that only uses the loop's own vocabulary. */
function tinyVocabLoopStart(text: string): number {
  const vocab = new Set(words(text.slice(-TINY_VOCAB_TAIL)).map(normalizeWord));
  let start = text.length;
  for (const token of [...text.matchAll(/\S+/g)].reverse()) {
    if (!SCAFFOLD_TOKEN.test(token[0]) && !vocab.has(normalizeWord(token[0]))) break;
    start = token.index ?? start;
  }
  return start;
}

/** Share of letter/digit graphemes among the non-whitespace ones, or null when
 *  there is too little material — under `minGraphemes` graphemes AND under
 *  `minUnits` code units — to judge. */
function letterShare(sample: string, minGraphemes: number, minUnits: number): number | null {
  let total = 0;
  let units = 0;
  let lettered = 0;
  for (const { segment } of graphemeSegmenter.segment(sample)) {
    if (/^\s+$/.test(segment)) continue;
    total++;
    units += segment.length;
    if (LETTER_OR_DIGIT.test(segment)) lettered++;
  }
  if (total === 0 || (total < minGraphemes && units < minUnits)) return null;
  return lettered / total;
}

function lowInformation(sample: string, minGraphemes: number, minUnits = Infinity): boolean {
  const share = letterShare(sample, minGraphemes, minUnits);
  if (share === null || share >= LOW_INFO_LETTER_FLOOR) return false;
  // Same gate as everywhere else: a table skeleton has no letters either.
  return !isStructuralScaffolding(sample);
}

/** Whether a tail carries (almost) no language: ≥ 300 non-whitespace graphemes
 *  (or ≥ 1.000 units of them) of which under 10% hold a letter or digit, and
 *  not table scaffolding. */
export function isLowInformationTail(sample: string): boolean {
  return lowInformation(sample, LOW_INFO_MIN_GRAPHEMES, LOW_INFO_MIN_UNITS);
}

/** Graphemes a backscan window of ~600 units needs to be judged letterless —
 *  the full-window floor would need 3.300 units of 11-unit ZWJ emoji. */
const SCAN_MIN_GRAPHEMES = 40;
/** How far a letterless judgement looks at either side of a cut. */
const LETTERLESS_REACH = 600;
/** Graphemes after the last letter that may still close its sentence
 *  (`du …`, `fertig!"`). Capped, because punctuation alone is junk too: a
 *  `:-):-)` run is nothing but punctuation and would otherwise all count. */
const CLOSING_REACH = 3;

/** Where the language before `pos` ends: after the last letter/digit grapheme
 *  in the `LETTERLESS_REACH` units before it, plus the punctuation closing that
 *  sentence. `pos` when no letter is in reach. */
function languageEnd(text: string, pos: number): number {
  const from = Math.max(0, pos - LETTERLESS_REACH);
  const segments = [...graphemeSegmenter.segment(text.slice(from, pos))];
  let last = -1;
  for (let i = segments.length - 1; i >= 0; i--) {
    if (LETTER_OR_DIGIT.test(segments[i].segment)) {
      last = i;
      break;
    }
  }
  if (last < 0) return pos;
  let end = last;
  for (let i = last + 1; i < segments.length && i <= last + CLOSING_REACH; i++) {
    const segment = segments[i].segment;
    if (/^\p{P}+$/u.test(segment)) end = i;
    else if (!/^\s+$/.test(segment)) break;
  }
  return from + segments[end].index + segments[end].segment.length;
}

/** Whether what follows `pos` is a letterless run. */
function precedesLetterlessRun(text: string, pos: number): boolean {
  return lowInformation(text.slice(pos, pos + LETTERLESS_REACH), SCAN_MIN_GRAPHEMES);
}

/** Whether a text SAMPLE of ~{@link DEGEN_WINDOW} chars reads as degenerate.
 *  The word-diversity floor is calibrated to THIS window size (distinct count
 *  stays constant in spam while total grows) — do not reuse it on smaller
 *  windows; that is what the vocabulary-overlap scan below is for. */
export function isDegenerateSample(sample: string): boolean {
  // Before either metric: neither of them can tell layout from repetition.
  if (isStructuralScaffolding(sample)) return false;
  if (wordDiversity(sample, MIN_WORDS) < WORD_DIVERSITY_FLOOR) return true;
  if (selfSimilarity(sample) >= SELF_SIMILARITY_FLOOR) return true;
  return isLowInformationTail(sample);
}

/**
 * Where the healthy prefix ends: the highest cut position at/below `detectedAt`
 * whose preceding window no longer reads as spam.
 *
 * "Reads as spam" is judged against the DETECTED tail, not by an absolute
 * threshold: diversity ratios shift with window size, but the spam's
 * vocabulary is a fixed small set — a scan window drawing ≥ half its words
 * from it is still spam. Windows without enough words to judge (whitespace-free
 * smiley/digit runs) fall back to the periodicity metric.
 *
 * The guard fires within ~window+stride of onset, so a bounded backscan always
 * reaches the boundary; the floor only wins when everything scanned is spam.
 */
export function findDegenerationCut(text: string, detectedAt: number): number {
  return backscan(
    text,
    detectedAt,
    new Set(words(text.slice(Math.max(0, detectedAt - DEGEN_WINDOW), detectedAt)))
  );
}

const SCAN_WINDOW = 600;
const SCAN_STEP = 200;
const MAX_BACKSCAN = 6000;
/** Below this word diversity (lettered words only), the window in front of a
 *  letterless run is junk too. Measured on 600 units: German prose 0.87, a
 *  400-unit stretch of terminator spam 0.45, a markdown table 0.44. Not the
 *  0.16 floor — that one is calibrated to 2.000-unit windows, where a junk
 *  vocabulary has been drawn often enough to look small.
 *
 *  The knowing trade: a templated bullet list measures 0.22, so a list that
 *  directly precedes a letterless run is cut along with it. Its numbers and
 *  names should then count as lost in {@link cutLostContent}, so the notice
 *  would ride along — expected, not measured. */
const LETTERED_JUNK_DIVERSITY = 0.5;
const LETTERED_JUNK_MIN_WORDS = 20;

/** Whether a token carries language — emoji clusters and smileys do not. */
const isLettered = (token: string): boolean => LETTER_OR_DIGIT.test(token);

/** Start of the run of junk tokens — spam vocabulary, scaffolding or letterless —
 *  that ends at `pos`, within the scan window before it; `pos` when the last
 *  token is language. */
function spamRunStart(text: string, pos: number, spamVocab: Set<string>): number {
  const from = Math.max(0, pos - SCAN_WINDOW);
  const tokens = [...text.slice(from, pos).matchAll(/\S+/g)];
  let start = pos;
  let last = tokens.length - 1;
  // A token the scan position cuts in half ("Fert|ig.**") is in no vocabulary;
  // it goes either way, so step over it rather than stop on it.
  const tail = tokens[last];
  if (tail && from + (tail.index ?? 0) + tail[0].length === pos && /\S/.test(text[pos] ?? '')) {
    start = from + (tail.index ?? 0);
    last--;
  }
  for (let i = last; i >= 0; i--) {
    const token = tokens[i][0];
    if (!spamVocab.has(token) && !SCAFFOLD_TOKEN.test(token) && isLettered(token)) break;
    start = from + (tokens[i].index ?? 0);
  }
  return start;
}

/** @param exactTail set when the scan continues behind a letterless run and
 *  `spamVocab` is the junk standing in front of it. Letterless tokens then
 *  count as junk too (the two kinds alternate), and the window the scan stops
 *  at is trimmed of its trailing junk instead of being kept whole — up to ~300
 *  units of spam at window granularity. */
function backscan(
  text: string,
  detectedAt: number,
  spamVocab: Set<string>,
  exactTail = false
): number {
  let crossingLetterless = false;
  const readsAsSpam = (sample: string): boolean => {
    // The same gate the detector uses, for the same reason — without it the fix
    // only moves the bug one function along. A table window keeps almost no
    // words after the scaffold filter, so it falls through to the character-
    // based periodicity test and reads as spam there. The backscan would then
    // run THROUGH a legitimate table standing in front of real spam and cut it
    // out of the prefix we keep.
    if (isStructuralScaffolding(sample)) return false;
    const w = words(sample);
    if (w.length >= 5) {
      let hits = 0;
      for (const word of w) if (spamVocab.has(word) || (exactTail && !isLettered(word))) hits++;
      return hits / w.length >= 0.5;
    }
    return selfSimilarity(sample) >= SELF_SIMILARITY_FLOOR;
  };
  const floor = Math.max(0, detectedAt - MAX_BACKSCAN);
  for (let pos = detectedAt; pos >= floor; pos -= SCAN_STEP) {
    const sample = text.slice(Math.max(0, pos - SCAN_WINDOW), pos);
    if (sample.length === 0) return 0;
    // Letterless junk (see isLowInformationTail) has no words to compare, and
    // shuffled or ZWJ runs defeat the periodicity test. Crossing it, the first
    // window with letters is the boundary — NOT a question for the vocabulary
    // test: a letterless run fires early, its detection window still holds
    // the healthy answer, and that answer's words would all read as "spam".
    // The window may end in up to ~500 units of the run (50 family emoji), so
    // the cut goes where the language stops, not at `pos`.
    if (lowInformation(sample, SCAN_MIN_GRAPHEMES)) {
      crossingLetterless = true;
      continue;
    }
    if (crossingLetterless) {
      const end = languageEnd(text, pos);
      // Junk with letters can stand in front of the letterless run (`Fertig.**
      // --- Ende.**` then `:-):-)`). Ask the window right before the run, with
      // a window-sized floor and over its LETTERED words only (each emoji
      // cluster would count as a distinct word) — and if it is junk, keep
      // scanning against ITS vocabulary: the detection window's would hold the
      // healthy answer.
      const adjacent = words(text.slice(Math.max(0, end - SCAN_WINDOW), end)).filter(isLettered);
      if (adjacent.length < LETTERED_JUNK_MIN_WORDS) return end;
      const vocab = new Set(adjacent);
      if (vocab.size / adjacent.length >= LETTERED_JUNK_DIVERSITY) return end;
      return backscan(text, end, vocab, true);
    }
    if (!readsAsSpam(sample)) return exactTail ? spamRunStart(text, pos, spamVocab) : pos;
  }
  return floor;
}

/** How far back a cut may be nudged to land on a readable ending. */
const BOUNDARY_LOOKBACK = 400;

/**
 * Move a cut back to the last place a reader would accept as an ending.
 *
 * Both cut paths return a raw character offset, and both were observed ending
 * mid-token in production: `"…bezieht sich daher nur a"` (12:22) and
 * `"…| einen Aktionsplan gegen | | | |\n| Hit"` (12:26). The engine even logs
 * `answer ends mid-sentence` about its own output and does nothing with it.
 *
 * Order matters: paragraph, then LINE, then sentence. The line rung is there
 * for tables — half a table row is exactly as broken as half a word, and a
 * sentence-only rule would happily stop inside one.
 */
export function snapToBoundary(text: string, pos: number): number {
  if (pos <= 0) return 0;
  const from = Math.max(0, pos - BOUNDARY_LOOKBACK);
  const window = text.slice(from, pos);

  const paragraph = window.lastIndexOf('\n\n');
  if (paragraph >= 0) return toGraphemeBoundary(text, from + paragraph);
  const line = window.lastIndexOf('\n');
  if (line >= 0) return toGraphemeBoundary(text, from + line);

  let sentence = -1;
  for (const match of window.matchAll(/[.!?:][)"»']?\s/g)) {
    sentence = (match.index ?? 0) + match[0].length;
  }
  return toGraphemeBoundary(text, sentence >= 0 ? from + sentence : pos);
}

/** The nearest grapheme boundary at or before `pos`. Without it a cut with no
 *  readable boundary in reach lands on an arbitrary UTF-16 offset — inside a
 *  surrogate pair or a ZWJ sequence, which the client renders as tofu. The
 *  newline rungs need it too: `\r\n` is one grapheme. */
function toGraphemeBoundary(text: string, pos: number): number {
  if (pos <= 0 || pos >= text.length) return pos;
  return graphemeSegmenter.segment(text).containing(pos)?.index ?? pos;
}

/** Distinct words the cut removed that the kept text does not already contain.
 *  Above this, the cut took real content with it. Junk stays far below by
 *  construction — it repeats a handful of tokens (measured 13.08.2026: one
 *  distinct word for the `---.` run, under two dozen for `+. **END**! ~~~`). */
const LOST_VOCAB_FLOOR = 30;

/**
 * Whether the cut cost the reader anything.
 *
 * The notice warns about LOST CONTENT, so it must be asked about content, not
 * about the cut. Two removals look identical to the guard and are opposites to
 * the reader: a run of dashes leaves the answer complete, half a paragraph does
 * not. Vocabulary separates them — junk repeats a few tokens, and a re-emitted
 * copy of the answer says nothing the kept text does not already say. Only
 * words that are genuinely NEW count as loss.
 */
export function cutLostContent(kept: string, removed: string): boolean {
  const known = new Set(words(kept));
  const novel = new Set<string>();
  for (const word of words(removed)) {
    // Letterless tokens carry no content: a shuffled emoji run split by the odd
    // space yields hundreds of distinct "words" and would announce a loss that
    // is not there.
    if (known.has(word) || !isLettered(word)) continue;
    novel.add(word);
    if (novel.size > LOST_VOCAB_FLOOR) return true;
  }
  return false;
}

/**
 * Drop the scaffolding the cut left dangling at the end.
 *
 * The scaffolding gate keeps tables safe by declaring pure layout "never spam",
 * so the backscan stops the moment it reaches one — whatever divider stands
 * between the answer and the junk therefore survives the cut. Twice live on
 * 13.08.2026: at 14:02 as ONE runaway row of 1.305 chars, at 22:12 as NINE
 * short `---` rules after a complete table. Both are the same thing seen from
 * two sides, so the rule is about position rather than length: trailing
 * scaffolding, however it is broken into lines.
 *
 * Walking backwards stops at the first line that carries text, and never
 * consumes the whole answer. It runs ONLY after the guard has fired, so no
 * healthy answer is ever measured against it.
 */
export function trimTrailingScaffoldLine(text: string): string {
  let rest = text.trimEnd();
  for (;;) {
    const start = rest.lastIndexOf('\n') + 1;
    const line = rest.slice(start);
    // Stop at the first line that carries text, and never consume the whole
    // answer — a text made only of scaffolding is the cut's problem, not this
    // function's.
    if (start === 0 || line.length === 0 || !isStructuralScaffolding(line)) return rest;
    rest = rest.slice(0, start).trimEnd();
  }
}

// ── Long-range repetition ────────────────────────────────────────────────────
//
// The failure the two window metrics above cannot see (live 12.08.2026,
// 12:22:08): the model wrote the COMPLETE answer, decided it was not clean
// enough, announced "Korrigierte Ausgabe" and wrote it again. Seven times, over
// 45.711 chars. Every window of that is flawless German with ordinary word
// diversity — the guard only woke up at the very end, when the model started
// spelling "FERTIG" one letter per line, which finally looked local enough.
//
// So the signal has to be long-range: is this passage one the model already
// wrote thousands of chars ago? Shingles answer that in one pass.

/** Window hashed as one shingle. Long enough that ordinary German phrases do
 *  not collide by accident, short enough to catch a re-emitted paragraph. */
const SHINGLE_LENGTH = 48;
/** How far back a match must be to count.
 *
 *  Measured against the FIRST sighting of a shingle, so for an exactly periodic
 *  passage the distance grows with every repetition and crosses this threshold
 *  on its own after ~1.200 chars. That is intended — it is what lets the same
 *  scan see short-period junk, which `rawCut` relies on — but it means the
 *  threshold is NOT by itself a defence against repetitive layout. The earlier
 *  claim here, that a table repeating `| Vollständig | - |` every ~40 chars
 *  never reaches this distance, was wrong; the scaffolding check on the run is
 *  what actually holds that line. */
const MIN_REPEAT_DISTANCE = 1200;
/** Contiguous repeated text needed before we call it a loop. A quotation, a
 *  restated heading or a summarised bullet stays under this; an answer written
 *  a second time blows past it immediately. */
export const REPEAT_RUN_CHARS = 480;
/** Stop growing the index once a stream is this long — it has either fired by
 *  now or it is not this kind of failure, and the map must not grow unbounded. */
const MAX_INDEXED_CHARS = 120_000;
/** Window used to ask "was the text right before the onset already junk?".
 *
 *  Exactly {@link MIN_REPEAT_DISTANCE}, and that is structural rather than
 *  tuned: short-period junk cannot match ITSELF until that much of it exists,
 *  so its run always starts at least this far inside the junk and the probe is
 *  guaranteed to be pure junk. A re-emitted answer's onset, by contrast, has
 *  the healthy original directly behind it. Shorter probes are not just less
 *  accurate but structurally wrong — under MIN_WORDS the diversity metric
 *  reports "healthy" for anything, and the periodicity metric only sees
 *  periods up to MAX_PERIOD (60), which a ~70-char junk phrase already exceeds. */
const ONSET_PROBE = MIN_REPEAT_DISTANCE;

/** Cheap non-cryptographic hash of text[start, start+SHINGLE_LENGTH).
 *  Indexed at EVERY offset on purpose: a strided index only matches when the
 *  repetition happens to land on the same stride, and a re-emitted answer
 *  starts wherever the preamble ("Endgültige Version:") happens to end. */
function shingleHash(text: string, start: number): number {
  let h = 0;
  for (let i = start; i < start + SHINGLE_LENGTH; i++) {
    h = (Math.imul(h, 131) + text.charCodeAt(i)) | 0;
  }
  return h;
}

// ── Repeated closing offer ───────────────────────────────────────────────────
//
// The failure every check above is blind to (live 06.11.2026, Gemma 4 31B on
// the unified loop): after a finished post the model offered the sharepic,
// judged its own wording against the prompt's then "genau EINE kurze
// Rückfrage", and "corrected" it — "– korrigiert: …", "– so, jetzt sauber,
// genau eine Frage: …", "– ich halte mich an die Regel: …" — until the user
// pressed stop. Measured on the screenshot: word diversity 0.239 (floor 0.16:
// every connector was fresh), repeated units of 100–180 chars (the long-range
// run needs 480 in one piece), a period near 150 (periodicity sees ≤ 60). And
// DEGEN_MIN_LENGTH would have let ~45 repetitions stream even past a metric
// that saw it.
//
// Repetition in general cannot be the signal here: templated lists and the
// variants of a multi-platform post repeat legitimately and measured within
// reach of this loop (48 % against 76 % shingle coverage of the tail). The
// signal is narrower, and holds against both: the SAME OFFER, in the model's
// own first person, made again at short distance. A post for its readers does
// not say "Soll ich …", and no answer has a reason to make one offer three
// times. That is also why this check may speak from the first sentence on —
// what the cut removes is, by construction, the offer again.

/** Near-identical offers that make a loop. Two can be a restatement. */
const OFFER_REPEATS = 3;
/** Most text between two offers of one run. The live loop put ≤ 60 chars of
 *  connector between them, ~110 where a variant listed street names and the
 *  sentence split at "Str.". Platform variants that close on the same line
 *  stand further apart: each carries its own post. */
const OFFER_MAX_GAP = 200;
/** Word-set overlap (Jaccard) at which two offers are one. The live variants
 *  („… und dem BA-Hinweis (19.11.2026) erstellen?" against „… und dem Hinweis
 *  auf den Bauausschuss am 19.11.2026 machen?") measure ≥ 0.65; different
 *  offers in a row („… kürzen?", „… Hashtags ergänzen?") stay near 0.3. */
const OFFER_SIMILARITY = 0.6;
const OFFER_MIN_WORDS = 4;
/** Tail searched for the run: three offers and their gaps fit with room. */
const OFFER_SCAN_TAIL = 1500;
/** An offer without a question mark still addresses the person — in the Du
 *  form the answer prompt asks for — or names its material. Keeps first-person
 *  lines that offer nothing out of the count. Not „euch": that is how a post
 *  speaks to its READERS („Ich kann es kaum erwarten, euch zu sehen!"). */
const OFFER_ADDRESS = /(?<!\p{L})(?:dir|daraus|dazu)(?!\p{L})/iu;

function wordSet(sentence: string): Set<string> {
  return new Set(sentence.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
}

function jaccard(a: Set<string>, b: Set<string>): number {
  let shared = 0;
  for (const word of a) if (b.has(word)) shared++;
  return shared / (a.size + b.size - shared);
}

/**
 * Where the answer ended: after the first offer of a run of
 * {@link OFFER_REPEATS} near-identical ones, or null when there is no run.
 *
 * Offers form a run while the text between consecutive ones stays under
 * {@link OFFER_MAX_GAP}. A different offer inside the run (a variant the
 * sentence split cut short) neither counts nor breaks it. Only closed
 * sentences count, so a stream cannot end the kept answer mid-offer.
 */
function repeatedOfferEnd(text: string): number | null {
  const from = Math.max(0, text.length - OFFER_SCAN_TAIL);
  const offers: Array<{ start: number; end: number; words: Set<string> }> = [];
  for (const match of sentences(text.slice(from))) {
    const sentence = match[0].trimEnd();
    if (!/[.!?]$/.test(sentence) || !FIRST_PERSON_OFFER_RE.test(sentence)) continue;
    if (!sentence.endsWith('?') && !OFFER_ADDRESS.test(sentence)) continue;
    const words = wordSet(sentence);
    if (words.size < OFFER_MIN_WORDS) continue;
    const start = from + match.index;
    offers.push({ start, end: start + sentence.length, words });
  }
  let runStart = 0;
  for (let k = 0; k < offers.length; k++) {
    if (k > 0 && offers[k].start - offers[k - 1].end > OFFER_MAX_GAP) runStart = k;
    let first: number | null = null;
    let count = 1;
    for (let j = runStart; j < k; j++) {
      if (jaccard(offers[j].words, offers[k].words) < OFFER_SIMILARITY) continue;
      first ??= j;
      count++;
    }
    if (first !== null && count >= OFFER_REPEATS) return closeEmphasis(text, offers[first].end);
  }
  return null;
}

/** Extend a cut over the markup that closes its sentence („…?**"), so an
 *  emphasised offer does not leave the kept answer half bold. */
function closeEmphasis(text: string, pos: number): number {
  let end = pos;
  while (end < text.length && (text[end] === '*' || text[end] === '_')) end++;
  return end;
}

/**
 * The text that stands after a cut at `cut`: the healthy prefix, plus
 * {@link DEGENERATION_NOTICE} when the cut took real content with it. Empty
 * when nothing healthy precedes the cut — callers decide what to show then.
 */
export function trimDegenerate(text: string, cut: number): string {
  const kept = text.slice(0, cut).trimEnd();
  if (kept.length === 0) return '';
  return cutLostContent(kept, text.slice(cut)) ? `${kept}\n\n${DEGENERATION_NOTICE}` : kept;
}

export interface DegenerationGuard {
  /** Feed the FULL accumulated text after each delta; true once degenerate.
   *  Internally strided — cheap enough to call per chunk. */
  check(text: string): boolean;
  /** Where the healthy prefix ends, for the text that tripped {@link check}.
   *  Right after the first offer when the closing offer looped; the exact
   *  onset when the long-range detector fired — no backscan, no guessing —
   *  and {@link findDegenerationCut} otherwise. */
  cutAt(text: string): number;
}

export function createDegenerationGuard(): DegenerationGuard {
  let nextCheckAt = LOW_INFO_MIN_LENGTH;
  let fired = false;
  /** Set only by the long-range detector: the exact offset at which the model
   *  started repeating itself. */
  let repeatOnset: number | null = null;
  /** Set only by the offer check: where the first of the repeated offers ends. */
  let offerEnd: number | null = null;
  /** How far the offer check has read. It reruns only when a sentence could
   *  have closed since — a terminator in the new text. */
  let offersReadTo = 0;
  /** Set only by the tiny-vocabulary check (below DEGEN_MIN_LENGTH). */
  let tinyVocabFired = false;

  /** Hash → the offset it was FIRST seen at, deliberately never updated.
   *
   *  Review of this PR proposed tracking the LAST sighting instead, so the
   *  distance would measure one period rather than growing without bound. That
   *  reading is right about the mechanism and wrong about the intent: the
   *  growing distance is what also makes short-period junk match itself once
   *  ~1.200 chars of it exist, and `rawCut` documents and depends on exactly
   *  that to place the cut at the junk's start. Switching to last-seen removes
   *  the mechanism and leaves ~280 chars of spam in the kept answer (measured,
   *  loopEngine.vitest.ts).
   *
   *  What the finding got right is that this path knew nothing of the
   *  scaffolding gate — see the run check below. */
  const firstSeen = new Map<number, number>();
  let indexedUpTo = 0;
  let runStart: number | null = null;

  /** Index every new offset and report whether a long-enough repeated run has
   *  accumulated. Runs once per new char over the stream's life, so the total
   *  cost is linear in the answer length. */
  function scanForRepeats(text: string): boolean {
    const limit = Math.min(text.length, MAX_INDEXED_CHARS) - SHINGLE_LENGTH;
    for (let start = indexedUpTo; start <= limit; start++) {
      const hash = shingleHash(text, start);
      const previous = firstSeen.get(hash);
      indexedUpTo = start + 1;
      if (previous === undefined || start - previous < MIN_REPEAT_DISTANCE) {
        runStart = null;
        if (previous === undefined) firstSeen.set(hash, start);
        continue;
      }
      if (runStart === null) runStart = start;
      if (start + SHINGLE_LENGTH - runStart < REPEAT_RUN_CHARS) continue;
      // Belt and braces with the distance test above: a repeated run made only
      // of table skeleton is layout, and a shingle index cannot tell layout
      // from a re-emitted answer any better than the window metrics could.
      // Dropping the run rather than returning lets a REAL repeat that follows
      // the table still accumulate its own 480 chars.
      if (isStructuralScaffolding(text.slice(runStart, start + SHINGLE_LENGTH))) {
        runStart = null;
        continue;
      }
      repeatOnset = runStart;
      return true;
    }
    return false;
  }

  return {
    check(text: string): boolean {
      if (fired) return true;
      // Ahead of the length gate: a looping offer has no prose to amputate, and
      // every stride of waiting is another offer on the wire.
      if (/[.!?]/.test(text.slice(offersReadTo))) {
        offersReadTo = text.length;
        offerEnd = repeatedOfferEnd(text);
        if (offerEnd !== null) {
          fired = true;
          return true;
        }
      }
      if (text.length < nextCheckAt) return false;
      nextCheckAt = text.length + DEGEN_CHECK_STRIDE;
      const tail = text.slice(-DEGEN_WINDOW);
      // Below DEGEN_MIN_LENGTH only the checks whose false hit cannot cost prose
      // speak: letterless tails (see LOW_INFO_MIN_LENGTH) and tiny-vocabulary
      // loops (see isTinyVocabularyLoop).
      if (text.length < DEGEN_MIN_LENGTH) {
        if (isTinyVocabularyLoop(text)) tinyVocabFired = true;
        else if (!isLowInformationTail(tail)) return false;
        fired = true;
        return true;
      }
      if (scanForRepeats(text) || isDegenerateSample(tail)) {
        fired = true;
        return true;
      }
      return false;
    },
    cutAt(text: string): number {
      // Already a sentence end, with its closing markup: nothing to snap.
      if (offerEnd !== null) return offerEnd;
      const raw = rawCut(text);
      // Snapping retreats to a sentence end so the answer does not stop
      // mid-word. Where a letterless run starts there is no word to break, and
      // the retreat would only throw away the sentence the junk interrupted —
      // the live 27.10. text fell back from "…Grünerator könntest du …" to
      // "Übrigens:". Grapheme rounding still applies.
      const snapped = precedesLetterlessRun(text, raw)
        ? toGraphemeBoundary(text, raw)
        : snapToBoundary(text, raw);
      // Last: the backscan cannot cross a scaffold row, so it may have stopped
      // ON one. Only trimming, never extending — the offset can shrink.
      return trimTrailingScaffoldLine(text.slice(0, snapped)).length;
    },
  };

  /** The cut before it is nudged onto a readable boundary. */
  function rawCut(text: string): number {
    // Exact, not windowed: this check fires early, so the healthy answer sits
    // within a window of the loop and the 600-char backscan would swallow it.
    if (tinyVocabFired) return tinyVocabLoopStart(text);
    if (repeatOnset === null) return findDegenerationCut(text, text.length);
    // `repeatOnset` is where the run of repeated shingles STARTS, which is
    // the true onset only for long-range repetition. Short-period junk
    // ("--- Ende.** --- Fertig.** ---") also matches itself, but not until
    // MIN_REPEAT_DISTANCE of it has piled up — so its run starts ~1200 chars
    // deep in the junk, and cutting there would keep all of it.
    //
    // The window before the onset tells the two apart: for a re-emitted answer
    // it is the healthy original (stop exactly there), for junk it is more junk.
    //
    // Probed over ONSET_PROBE, not DEGEN_WINDOW: a 2000-char window reaching
    // back from a junk run still holds the healthy prose that preceded it, and
    // the mixture measures healthy — which is the whole question here.
    const before = text.slice(Math.max(0, repeatOnset - ONSET_PROBE), repeatOnset);
    // A letterless block repeated as a whole: the subtraction below assumes
    // a period under MIN_REPEAT_DISTANCE and lands inside a longer block
    // (measured: ~120 party emoji kept). The probe window is pure junk by the
    // argument above, so the backscan starts in the run and finds the language.
    if (lowInformation(before, SCAN_MIN_GRAPHEMES)) return findDegenerationCut(text, repeatOnset);
    if (!isDegenerateSample(before)) return repeatOnset;

    // Junk: subtract exactly the distance the run needed in order to exist.
    // Junk cannot match itself until MIN_REPEAT_DISTANCE of it has piled up, so
    // its run necessarily starts that far past the true onset — subtracting it
    // lands back at the start. This replaces a backscan over `findDegeneration-
    // Cut`'s spam VOCABULARY, which cannot decide this case either way: sampled
    // wide it swallows the words of a templated answer and then eats the answer
    // itself, sampled narrow it misses shuffled junk phrases and stops early.
    // Arithmetic beats a threshold here.
    return Math.max(0, repeatOnset - MIN_REPEAT_DISTANCE);
  }
}
