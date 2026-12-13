import { describe, expect, it } from 'vitest';

import {
  createDegenerationGuard,
  findDegenerationCut,
  isDegenerateSample,
  isLowInformationTail,
  isTinyVocabularyLoop,
  isStructuralScaffolding,
  trimTrailingScaffoldLine,
  cutLostContent,
  DEGEN_MIN_LENGTH,
  REPEAT_RUN_CHARS,
  snapToBoundary,
  trimDegenerate,
  type DegenerationGuard,
} from './degeneration.js';

// ── Samples ──────────────────────────────────────────────────────────────────
// The spam patterns are lifted from the live incident (12.08.2026): shuffled
// terminator phrases, smiley/dash runs, digit cycles. The healthy samples are
// deliberately the REPETITIVE end of legitimate output (lists, tables), because
// that is where a naive detector false-positives.

const TERMINATOR_POOL = [
  '--- FINAL & KORREKT: ---',
  'Antwort steht oben. ---',
  'Fertig.** ---',
  'Ende.** ---',
  'Danke! 😊 ---',
  'Abschluss.** ---',
  'FERTIG --- ENDE ---',
  'ANTWORT: SIEHE ERSTE ANTWORT. ---',
];

/** Deterministic shuffle-ish sequence so the test is stable. */
function terminatorSpam(chars: number): string {
  let out = '';
  let i = 0;
  while (out.length < chars) {
    out += `${TERMINATOR_POOL[(i * 7 + 3) % TERMINATOR_POOL.length]} `;
    i++;
  }
  return out.slice(0, chars);
}

function repeatTo(pattern: string, chars: number): string {
  return pattern.repeat(Math.ceil(chars / pattern.length)).slice(0, chars);
}

const GERMAN_PROSE = `Die Grünen betonen, dass die aktuelle Preisentwicklung Studierende und Auszubildende besonders hart trifft. Viele müssen neben dem Studium arbeiten, was häufig zu Verzögerungen beim Abschluss oder sogar zum Abbruch führt. Da 83,4 % der Studierenden in Städten leben, liegen die Wohnkosten dort oft über der BAföG-Wohnkostenpauschale. Zudem reicht die Mindestausbildungsvergütung von 682 Euro oft nicht für ein WG-Zimmer aus. Die Bundesregierung stellt zwar Milliardenhilfen bereit, aber keine gezielte Unterstützung für junge Menschen. Ihre Forderungen lauten: Direkte Auszahlung des Kindergelds an junge Menschen in Ausbildung als erste Säule der Finanzierung, eine Grundsicherung, die tatsächliche Bedarfe deckt, und ein Sofortprogramm für studentisches Wohnen. `;

function prose(chars: number): string {
  return repeatTo(GERMAN_PROSE, chars);
}

/** Genuinely VARIED prose — a repeated identical paragraph is itself
 *  degenerate, so the healthy-stream tests need fresh content per chunk. */
function variedProse(chunk: number): string {
  const sentences = GERMAN_PROSE.split('. ');
  const s = sentences[chunk % sentences.length];
  return `Im Abschnitt ${chunk} zum Thema ${chunk * 7} heißt es: ${s} — beschlossen mit ${chunk * 3} Stimmen bei einem Budget von ${chunk * 11} Millionen Euro. `;
}

// Letterless runs (live 27.10.2026): thousands of emoji, shuffled party emoji
// and — in the local repro — ZWJ family sequences. Every metric above counted
// UTF-16 units and split words on whitespace, so these read as healthy.
const FAMILY = ['👨‍👩‍👧‍👦', '👩‍👩‍👦‍👦', '👨‍👩‍👧‍👧', '👩‍👩‍👧‍👦', '👩‍👩‍👦‍👧'];
const PARTY = ['🎉', '🎁', '🎈', '🎂'];

/** `n` items drawn from `pool` by a fixed LCG, with an occasional space. */
function shuffled(pool: string[], n: number, seed = 1): string {
  let state = seed;
  let out = '';
  for (let i = 0; i < n; i++) {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    out += pool[(state >>> 16) % pool.length];
    if ((state >>> 8) % 17 === 0) out += ' ';
  }
  return out;
}

const liveCase =
  'Übrigens: Mit dem Grünerator könntest du … 🌿📊✨💚🌻🐝🌈🏳️‍🌈🏳️‍⚧️♿️🧕🧑‍🦽‍➡️' + shuffled(FAMILY, 900);

/** Feed `check` the way a stream does, in stride-sized steps; the length at
 *  the first `true`, or Infinity when it never fires. */
function firstFiringLength(guard: DegenerationGuard, text: string): number {
  for (let len = 250; ; len += 250) {
    const at = Math.min(len, text.length);
    if (guard.check(text.slice(0, at))) return at;
    if (at === text.length) return Infinity;
  }
}

const graphemes = (s: string): string[] =>
  [...new Intl.Segmenter('de', { granularity: 'grapheme' }).segment(s)].map((g) => g.segment);

// ── isDegenerateSample ───────────────────────────────────────────────────────

describe('isDegenerateSample', () => {
  it('flags shuffled terminator-phrase spam (word diversity)', () => {
    expect(isDegenerateSample(terminatorSpam(2000))).toBe(true);
  });

  it('flags smiley runs, dash cycles and digit cycles (periodicity)', () => {
    expect(isDegenerateSample(repeatTo(':-)', 2000))).toBe(true);
    expect(isDegenerateSample(repeatTo('E---F---', 2000))).toBe(true);
    expect(isDegenerateSample(repeatTo('1234567890', 2000))).toBe(true);
  });

  it('passes ordinary German prose', () => {
    expect(isDegenerateSample(prose(2000))).toBe(false);
  });

  it('passes a repetitive but legitimate bullet list', () => {
    const lines = Array.from(
      { length: 40 },
      (_, i) =>
        `- Wir fordern mehr Investitionen in Bereich ${i}: konkrete Maßnahme Nummer ${i * 3} mit Schwerpunkt auf Punkt ${i + 7}.`
    );
    expect(isDegenerateSample(lines.join('\n').slice(0, 2000))).toBe(false);
  });

  it('passes a markdown table with varied cells', () => {
    const rows = Array.from(
      { length: 40 },
      (_, i) =>
        `| 20${10 + i} | ${i * 137} Anträge | Landesverband ${i} | ${i % 2 ? 'Ja' : 'Nein'} |`
    );
    expect(isDegenerateSample(rows.join('\n').slice(0, 2000))).toBe(false);
  });

  it('is not tripped by a short divider line inside prose', () => {
    expect(isDegenerateSample(`${prose(900)}\n\n---\n\n${prose(900)}`)).toBe(false);
  });

  // ── The live false positive (12.08.2026 12:26:44) ──────────────────────────
  // A wide table whose later columns are empty truncated a HEALTHY 6.020-char
  // answer at 2.820 chars, mid-table. The window below is the one the log
  // printed as the reason.

  it('passes the empty-cell table window that truncated a live answer', () => {
    const window =
      ' - | - | - | - | - | - | - | - - | - | - | - | - | - - | - ' +
      '- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -';
    expect(isDegenerateSample(window)).toBe(false);
  });

  it('passes a wide table whose trailing columns are empty', () => {
    // The shape the model produced: a first column wrapping over several rows,
    // leaving every other cell blank.
    const rows = [
      '| Absatz (Original) | Überschrift | Status | Fehlt |',
      '|---|---|---|---|',
      ...Array.from({ length: 40 }, (_, i) =>
        i % 4 === 0
          ? `| Absatz Nummer ${i} beginnt | Schutz in Einrichtungen | Vollständig | - |`
          : '| | | | |'
      ),
    ];
    expect(isDegenerateSample(rows.join('\n').slice(-2000))).toBe(false);
  });

  it('still flags spam that only LOOKS like scaffolding', () => {
    // Same dashes, but with substance between them — this is the tail of the
    // 45.711-char incident, where the model spelled "FERTIG" one letter a line.
    expect(isDegenerateSample(repeatTo('--- **E** 😊.', 2000))).toBe(true);
    expect(isDegenerateSample(repeatTo('1234567890', 2000))).toBe(true);
    expect(isDegenerateSample(terminatorSpam(2000))).toBe(true);
  });

  // ── The two live tails of 13.08.2026, measured ─────────────────────────────
  // The diagnostic log printed the shape of both. They look alike in a 200-char
  // excerpt and must be judged differently, and the deciding property is
  // whether anything but scaffolding is left in the TAIL the metric reads.

  it('passes prose that ends in a table divider (13:24, removed 0)', () => {
    // Detected after 16.034 chars and then cut nothing, because detection asked
    // about scaffolding over 2.000 chars and the cut asked over 600. Both must
    // now say the same thing: layout.
    const window = prose(1400) + repeatTo('| --- | --- | -- ', 600);
    expect(isDegenerateSample(window)).toBe(false);
  });

  it('flags the dash-and-dot run that followed it (13:46, removed 2.149)', () => {
    // `lastLine=790c newlinesInWindow=4`. The dots are substance, so this is
    // not scaffolding — and it was real degeneration, correctly cut.
    const window = prose(1400) + repeatTo('---. ', 600);
    expect(isDegenerateSample(window)).toBe(true);
  });
});

describe('cutLostContent', () => {
  const answer = Array.from({ length: 30 }, (_, i) => variedProse(i)).join('');

  it('says no when only dashes were removed', () => {
    // 13.08.2026 13:46 and 14:02: the answer was complete, the notice under it
    // would have claimed otherwise.
    expect(cutLostContent(answer, repeatTo('---. ', 2200))).toBe(false);
    expect(cutLostContent(answer, repeatTo('--- ', 2200))).toBe(false);
    expect(cutLostContent(answer, repeatTo('| --- | -- ', 2200))).toBe(false);
  });

  it('says no for terminator spam — a handful of phrases, endlessly shuffled', () => {
    expect(cutLostContent(answer, terminatorSpam(2500))).toBe(false);
  });

  it('says no when the model merely wrote the answer twice', () => {
    // Nothing is lost: every word of the removed copy stands in the kept text.
    expect(cutLostContent(answer, `\n\nKorrigierte Ausgabe:\n\n${answer}`)).toBe(false);
  });

  it('says no when only a shuffled emoji run was removed', () => {
    expect(cutLostContent(prose(2000), shuffled(PARTY, 1500))).toBe(false);
  });

  it('says yes when the cut ate real prose', () => {
    const lost = Array.from({ length: 20 }, (_, i) => variedProse(100 + i)).join('');
    expect(cutLostContent(answer, lost + terminatorSpam(1500))).toBe(true);
  });
});

describe('trimTrailingScaffoldLine', () => {
  it('drops a runaway divider row the backscan could not cross', () => {
    // Live 13.08.2026 14:02: 2.248 chars were removed and the kept text STILL
    // ended `--- --- --- … ---`, directly above the notice.
    const answer = `${prose(800)}\n| Absatz | Status |\n| --- | --- |\n| Text hier | vollständig |\n`;
    const kept = answer + repeatTo('--- ', 1200);
    expect(trimTrailingScaffoldLine(kept)).toBe(answer.trimEnd());
  });

  it('leaves a normal table row alone', () => {
    const table = `${prose(600)}\n| Absatz Nummer 3 | Schutz in Einrichtungen | vollständig | - |`;
    expect(trimTrailingScaffoldLine(table)).toBe(table);
  });

  it('drops a trailing header separator with no rows under it', () => {
    // Behaviour change of 13.08.2026 22:12: trailing scaffolding is dropped
    // however it is broken into lines, so a lone `|---|` at the very end goes
    // too. It has nothing left to separate, and this only ever runs after the
    // guard fired.
    const answer = prose(600);
    expect(trimTrailingScaffoldLine(`${answer}\n|---|---|---|---|`)).toBe(answer.trimEnd());
  });

  it('drops a whole trailing RUN of short rules', () => {
    // The live shape: complete table, then nine `---` the model had already
    // begun spraying. One long line and nine short ones are the same failure.
    const answer = `${prose(600)}\n| Absatz | Status |\n| Text hier | vollständig |`;
    const kept = `${answer}\n\n---\n\n---\n\n---\n\n---\n\n------\n\n---\n`;
    expect(trimTrailingScaffoldLine(kept)).toBe(answer);
  });

  it('leaves a long line that carries text alone', () => {
    const long = `${prose(600)}\n${GERMAN_PROSE}`;
    expect(trimTrailingScaffoldLine(long)).toBe(long.trimEnd());
  });
});

describe('isStructuralScaffolding', () => {
  it('recognises table skeletons and rules', () => {
    expect(isStructuralScaffolding(repeatTo('| - ', 600))).toBe(true);
    expect(isStructuralScaffolding(repeatTo('|---', 600))).toBe(true);
    expect(isStructuralScaffolding(repeatTo('=', 600))).toBe(true);
  });

  it('does not swallow content that merely contains dashes', () => {
    expect(isStructuralScaffolding(prose(600))).toBe(false);
    expect(isStructuralScaffolding(repeatTo(':-)', 600))).toBe(false);
    expect(isStructuralScaffolding(repeatTo('1234567890', 600))).toBe(false);
    expect(isStructuralScaffolding(repeatTo('E---F---', 600))).toBe(false);
  });
});

// ── createDegenerationGuard ──────────────────────────────────────────────────

// ── findDegenerationCut ──────────────────────────────────────────────────────

describe('findDegenerationCut', () => {
  it('keeps a legitimate table that sits between the answer and the spam', () => {
    // Reported in review of the detector fix: gating only `isDegenerateSample`
    // moves the bug one function along. The backscan reaches 6000 chars, and a
    // table inside that range has almost no words after the scaffold filter —
    // so it used to fall through to the character-based periodicity test and be
    // read as "still spam", cutting the table out of the kept prefix.
    const answer = prose(1500);
    const table = Array.from({ length: 30 }, (_, i) =>
      i % 4 === 0 ? `| Absatz ${i} | Schutz | Vollständig | - |` : '| | | | |'
    ).join('\n');
    const text = `${answer}\n\n${table}\n\n${terminatorSpam(2500)}`;
    const cut = findDegenerationCut(text, text.length);
    expect(text.slice(0, cut)).toContain('| Absatz 28 |');
    expect(text.slice(0, cut)).not.toContain('FERTIG --- ENDE');
  });
});

describe('createDegenerationGuard', () => {
  it('stays quiet on a long healthy answer', () => {
    const guard = createDegenerationGuard();
    let text = '';
    for (let i = 0; i < 100; i++) {
      text += variedProse(i);
      expect(guard.check(text)).toBe(false);
    }
    expect(text.length).toBeGreaterThan(15_000);
  });

  it('fires once the tail window fills with spam, and latches', () => {
    const guard = createDegenerationGuard();
    let text = '';
    for (let i = 0; i < 25; i++) text += variedProse(i);
    const healthyLen = text.length;
    expect(guard.check(text)).toBe(false);
    let fired = false;
    // The incident shape: healthy answer, then the model cannot stop.
    for (let i = 0; i < 200 && !fired; i++) {
      text += terminatorSpam(200);
      fired = guard.check(text);
    }
    expect(fired).toBe(true);
    // Detection latency bounds what reaches the wire: window + stride, not 30k.
    expect(text.length).toBeLessThan(healthyLen + 4000);
    expect(guard.check(text)).toBe(true);
  });

  it('never judges anything under the minimum length', () => {
    // Letter-bearing on purpose: a letterless run (`:-)`) is judged from
    // LOW_INFO_MIN_LENGTH on — see the emoji-run suite below.
    const guard = createDegenerationGuard();
    expect(guard.check(terminatorSpam(DEGEN_MIN_LENGTH - 1))).toBe(false);
  });
});

// ── Long-range repetition (the 45.711-char incident) ─────────────────────────
// The model wrote the whole answer, announced "Korrigierte Ausgabe" and wrote
// it again — seven times. Every 2000-char window of that is flawless German, so
// neither window metric could see it.

describe('createDegenerationGuard — long-range repetition', () => {
  /** A complete, healthy answer. Long enough that a SECOND copy of it crosses
   *  DEGEN_MIN_LENGTH — below that the guard deliberately never looks, so a
   *  shorter fixture would only prove that the threshold holds. */
  function answer(): string {
    return Array.from({ length: 30 }, (_, i) => variedProse(i)).join('');
  }

  it('fires when the model writes the same answer a second time', () => {
    const guard = createDegenerationGuard();
    const first = answer();
    let text = first;
    expect(guard.check(text)).toBe(false);

    // The live preamble between the copies. The offset it introduces is exactly
    // why the index has to be alignment-independent.
    text += '\n\nKorrigierte Ausgabe (ohne interne Reflexion):\n\n';
    let fired = false;
    for (const piece of first.match(/.{1,200}/gs) ?? []) {
      text += piece;
      fired = guard.check(text);
      if (fired) break;
    }
    expect(fired).toBe(true);
    // Caught inside the second copy, not after seven of them.
    expect(text.length).toBeLessThan(first.length * 2);
  });

  it('cuts exactly where the repetition started', () => {
    const guard = createDegenerationGuard();
    const first = answer();
    const preamble = '\n\nKorrigierte Ausgabe:\n\n';
    let text = first;
    guard.check(text);
    text += preamble;
    for (const piece of first.match(/.{1,200}/gs) ?? []) {
      text += piece;
      if (guard.check(text)) break;
    }
    const cut = guard.cutAt(text);
    // Everything the model wrote once survives; the second copy is gone.
    expect(cut).toBeGreaterThanOrEqual(first.length);
    expect(cut).toBeLessThanOrEqual(first.length + preamble.length + REPEAT_RUN_CHARS);
  });

  it('ignores the repetition INSIDE a legitimate table', () => {
    // The Zuordnungstabelle from the live prompt: `| Vollständig | - |` over and
    // over, but only ~40 chars apart — far under the distance threshold.
    const guard = createDegenerationGuard();
    let text = variedProse(0) + variedProse(1);
    for (let i = 0; i < 120; i++) {
      text += `| Absatz ${i} beginnt hier | Überschrift ${i % 5} | Vollständig | - |\n`;
      expect(guard.check(text)).toBe(false);
    }
    expect(text.length).toBeGreaterThan(6000);
  });

  it('ignores a table of IDENTICAL empty rows', () => {
    // Review finding on #2573, and the gap the test above left open: its rows
    // all differ (`Absatz ${i}`), so they never form an exactly periodic run.
    // Identical rows do — and with the distance measured against the FROZEN
    // first sighting it grew past 1.200 by itself, so every later offset
    // counted as a long-range match and the detector fired on pure layout.
    // Same shape as the live false positive of 12.08.2026 12:26:44.
    const guard = createDegenerationGuard();
    let text = variedProse(0) + variedProse(1);
    for (let i = 0; i < 300; i++) {
      text += '| | | | |\n';
      expect(guard.check(text)).toBe(false);
    }
    expect(text.length).toBeGreaterThan(3000);
  });

  it('tolerates a passage quoted twice', () => {
    // A restated paragraph is normal writing. Only a RUN longer than
    // REPEAT_RUN_CHARS counts, so a single quoted block must pass.
    const guard = createDegenerationGuard();
    const quote = variedProse(3).slice(0, 400);
    let text = '';
    for (let i = 0; i < 6; i++) text += variedProse(i + 10);
    text += quote;
    for (let i = 0; i < 6; i++) text += variedProse(i + 30);
    text += `Wie oben zitiert: ${quote}`;
    expect(guard.check(text)).toBe(false);
  });

  it('does not eat a templated answer when only junk was appended', () => {
    // Prose whose sentences share most of their words — a translation table, a
    // list of demands, the "Punkt N:" shape our own prompts produce. The cut's
    // spam vocabulary used to be sampled wide enough to swallow those words,
    // after which every healthy window read as spam and the scan ran to its
    // 6000-char floor, deleting most of a good answer.
    const guard = createDegenerationGuard();
    let text = '';
    for (let i = 0; i < 40; i++) {
      text += `Punkt ${i}: Die Grünen fordern eine Ausbildungsgarantie mit ${i * 3} Maßnahmen und einem BAföG-Plus von ${i * 11} Euro.\n`;
    }
    const healthyLen = text.length;
    let fired = false;
    for (let i = 0; i < 200 && !fired; i++) {
      text += '--- Ende.** --- Fertig.** --- Danke! 😊 --- Abschluss.** --- FINAL --- ';
      fired = guard.check(text);
    }
    expect(fired).toBe(true);
    const cut = guard.cutAt(text);
    expect(cut).toBeGreaterThan(healthyLen - 600);
    expect(text.slice(0, cut)).not.toContain('Abschluss.**');
  });

  it('falls back to the window cut when only the window metrics fired', () => {
    const guard = createDegenerationGuard();
    let text = '';
    for (let i = 0; i < 25; i++) text += variedProse(i);
    const healthyLen = text.length;
    let fired = false;
    for (let i = 0; i < 200 && !fired; i++) {
      text += terminatorSpam(200);
      fired = guard.check(text);
    }
    expect(fired).toBe(true);
    const cut = guard.cutAt(text);
    expect(cut).toBeGreaterThan(healthyLen - 2000);
    expect(cut).toBeLessThanOrEqual(text.length);
  });
});

// ── findDegenerationCut ──────────────────────────────────────────────────────

describe('findDegenerationCut', () => {
  it('cuts near the prose/spam boundary', () => {
    let healthy = '';
    for (let i = 0; i < 30; i++) healthy += variedProse(i);
    const text = healthy + terminatorSpam(2500);
    const cut = findDegenerationCut(text, text.length);
    // The healthy prefix survives; at most a few hundred chars of spam remain.
    expect(cut).toBeGreaterThanOrEqual(healthy.length - 600);
    expect(cut).toBeLessThanOrEqual(healthy.length + 400);
  });

  it('cuts (nearly) everything when the answer was spam from the first token', () => {
    const text = repeatTo(':-)', 3500);
    expect(findDegenerationCut(text, text.length)).toBeLessThanOrEqual(300);
  });
});

// ── snapToBoundary ───────────────────────────────────────────────────────────
// Both live cuts ended mid-token: "…bezieht sich daher nur a" (12:22) and
// "…| einen Aktionsplan gegen | | | |\n| Hit" (12:26).

describe('snapToBoundary', () => {
  it('backs a mid-word cut up to the sentence that ended before it', () => {
    const text = 'Die Grünen fordern mehr Geld. Die Zuordnungstabelle bezieht sich daher nur a';
    const snapped = snapToBoundary(text, text.length);
    expect(text.slice(0, snapped)).toBe('Die Grünen fordern mehr Geld. ');
  });

  it('backs a half table row up to the previous row', () => {
    const table =
      '| Absatz | Überschrift | Status |\n| Erster Absatz | Schutz | Vollständig |\n| Hit';
    const snapped = snapToBoundary(table, table.length);
    expect(table.slice(0, snapped)).not.toContain('| Hit');
    expect(table.slice(0, snapped)).toContain('Vollständig');
  });

  it('prefers a paragraph break over a sentence end', () => {
    const text = 'Erster Absatz endet hier.\n\nZweiter Absatz. Und noch ein Satz. Halb';
    const snapped = snapToBoundary(text, text.length);
    expect(text.slice(0, snapped)).toBe('Erster Absatz endet hier.');
  });

  it('leaves the cut alone when no boundary is in reach', () => {
    const wall = 'a'.repeat(1000);
    expect(snapToBoundary(wall, 900)).toBe(900);
  });

  it('handles a cut at the very start', () => {
    expect(snapToBoundary('irgendwas', 0)).toBe(0);
  });
});

// ── Letterless runs ──────────────────────────────────────────────────────────

describe('isLowInformationTail', () => {
  it('flags a shuffled party-emoji run', () =>
    expect(isLowInformationTail(shuffled(PARTY, 1000).slice(-2000))).toBe(true));
  it('flags a ZWJ family run', () =>
    expect(isLowInformationTail(shuffled(FAMILY, 300))).toBe(true));
  it('leaves prose with a few emoji alone', () =>
    expect(isLowInformationTail(variedProse(2000) + ' 😊🌻')).toBe(false));
  it('leaves a long stretch of varied prose with emoji alone', () => {
    const text = Array.from({ length: 15 }, (_, i) => `${variedProse(i)}🌻 `).join('');
    expect(isLowInformationTail(text.slice(-2000))).toBe(false);
  });
  it('leaves a markdown table alone', () =>
    expect(isLowInformationTail('| a | b |\n|---|---|\n'.repeat(60))).toBe(false));
});

describe('createDegenerationGuard — emoji runs', () => {
  it('fires before 8000 units on a low-information tail', () => {
    const g = createDegenerationGuard();
    const t = 'Antwort.\n\n' + shuffled(PARTY, 1200);
    expect(firstFiringLength(g, t)).toBeLessThan(DEGEN_MIN_LENGTH);
  });

  it('cuts the live case before the emoji run, on a grapheme boundary', () => {
    const g = createDegenerationGuard();
    const len = firstFiringLength(g, liveCase);
    const kept = trimDegenerate(liveCase.slice(0, len), g.cutAt(liveCase.slice(0, len)));
    expect(kept).toMatch(/Grünerator könntest du/);
    expect(graphemes(kept).filter((s) => /\p{Extended_Pictographic}/u.test(s)).length).toBeLessThan(
      20
    );
    expect(kept).not.toMatch(
      /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/
    );
  });

  it('keeps none of a punctuation-only smiley run', () => {
    const g = createDegenerationGuard();
    const t = 'Das ist die Antwort. Sie endet hier' + repeatTo(':-)', 3000);
    const len = firstFiringLength(g, t);
    expect(len).toBeLessThan(DEGEN_MIN_LENGTH);
    const kept = trimDegenerate(t.slice(0, len), g.cutAt(t.slice(0, len)));
    expect(kept).toMatch(/^Das ist die Antwort\./);
    expect(kept).not.toContain(':-):-)');
  });

  it('keeps the sentence the run interrupted, with its punctuation', () => {
    const g = createDegenerationGuard();
    const t = 'Antwort.\n\nDas Ergebnis lautet: fertig! ' + shuffled(PARTY, 1500);
    const len = firstFiringLength(g, t);
    const kept = trimDegenerate(t.slice(0, len), g.cutAt(t.slice(0, len)));
    expect(kept.startsWith('Antwort.\n\nDas Ergebnis lautet: fertig!')).toBe(true);
    expect(graphemes(kept).filter((x) => /\p{Extended_Pictographic}/u.test(x))).toHaveLength(0);
  });

  /** ≥ 8000 units of varied prose, ending on a complete sentence. */
  function longProse(): string {
    let text = '';
    for (let i = 0; text.length < 8200; i++) text += variedProse(i);
    return text;
  }
  const PICTO = /\p{Extended_Pictographic}/u;

  it('cuts lettered junk that stands in front of a letterless run (review)', () => {
    const answer = longProse();
    const t = answer + terminatorSpam(1500) + repeatTo(':-)', 3000);
    const g = createDegenerationGuard();
    const len = firstFiringLength(g, t);
    const kept = trimDegenerate(t.slice(0, len), g.cutAt(t.slice(0, len)));
    expect(kept).not.toMatch(/Fertig\.\*\*|ANTWORT|:-\)/);
    // The whole answer, and no notice: only junk was removed (cutLostContent).
    expect(kept).toBe(answer.trimEnd());
  });

  it('cuts alternating lettered and letterless junk back to the prose (review)', () => {
    const answer = longProse();
    const t =
      answer +
      terminatorSpam(800) +
      shuffled(PARTY, 400) +
      terminatorSpam(400) +
      shuffled(PARTY, 1500, 7);
    const g = createDegenerationGuard();
    const len = firstFiringLength(g, t);
    const kept = trimDegenerate(t.slice(0, len), g.cutAt(t.slice(0, len)));
    expect(kept).not.toMatch(/Fertig\.\*\*|ANTWORT/);
    expect(graphemes(kept).filter((x) => PICTO.test(x))).toHaveLength(0);
    expect(kept).toBe(answer.trimEnd());
  });

  it.each([
    ['family', FAMILY, 130],
    ['party', PARTY, 720],
  ])(
    'cuts a repeated %s-emoji block found by the long-range detector (review)',
    (_name, pool, n) => {
      const answer = longProse();
      const block = shuffled(pool, n, 3);
      expect(block.length).toBeGreaterThan(1200);
      const t = answer + block.repeat(4);
      const g = createDegenerationGuard();
      // One big delta: the shingle index sees the whole repeat at once and fires
      // before the letterless check, so the cut goes through the repeat onset.
      expect(g.check(t)).toBe(true);
      const kept = trimDegenerate(t, g.cutAt(t));
      expect(graphemes(kept).filter((x) => PICTO.test(x))).toHaveLength(0);
      expect(kept.length).toBeGreaterThan(answer.length - 600);
    }
  );

  // Intended: a diagram with labels carries ≥ 10% letters and is left alone; a
  // box-drawing run WITHOUT labels is letterless and fires from 1500 on, like
  // any other letterless flood.
  it('leaves a labelled box-drawing diagram alone below 8000', () => {
    const row = '┌────────┐  ┌────────┐\n│ Antrag │──│ Partei │\n└────────┘  └────────┘\n';
    const diagram = 'Der Ablauf:\n\n' + repeatTo(row, 2400);
    const g = createDegenerationGuard();
    expect(firstFiringLength(g, diagram)).toBe(Infinity);
  });

  it('fires on an unlabelled box-drawing flood below 8000', () => {
    const flood = 'Der Ablauf:\n\n' + repeatTo('┌──┐└──┘│││', 2400);
    const g = createDegenerationGuard();
    expect(firstFiringLength(g, flood)).toBeLessThan(DEGEN_MIN_LENGTH);
  });

  it('stays quiet on a long healthy answer sprinkled with emoji', () => {
    const g = createDegenerationGuard();
    let text = '';
    for (let i = 0; i < 120; i++) {
      text += `${variedProse(i)}🎉🌻 `;
      expect(g.check(text)).toBe(false);
    }
  });
});

describe('snapToBoundary — graphemes', () => {
  it('never splits a ZWJ sequence when no boundary is in reach', () => {
    const run = FAMILY[0].repeat(100);
    const snapped = snapToBoundary(run, 505);
    expect(snapped % FAMILY[0].length).toBe(0);
    expect(snapped).toBeLessThanOrEqual(505);
  });
});

// ── Repeated closing offer (live 06.11.2026) ─────────────────────────────────
// Gemma 4 31B on the unified loop, after a finished post: the offer, then the
// offer "corrected" again and again with a fresh connector each time. Every
// window metric above measured it as healthy (word diversity 0.239), and the
// long-range run never reached 480 chars in one piece.

const LIVE_POST =
  'Gute Nachricht zur LKW-Umleitung: Die Verwaltung schlägt zwei Routen vor. Route 1 führt über die Plöner Str. zur Eutiner Str., Route 2 über die Lütjenburger Str. zur Bahnhofstr. Damit wird die Ortsmitte entlastet, und der Schulweg bleibt frei vom Durchgangsverkehr. Der Bauausschuss berät am 19.11.2026 öffentlich – kommt vorbei und redet mit!\n\n';
const LIVE_FIRST_OFFER =
  'Soll ich daraus ein Sharepic mit den beiden LKW-Routen und dem Hinweis auf den Bauausschuss am 19.11.2026 erstellen?';
/** Transcribed from the user's screenshot, verbatim. */
const LIVE_OFFER_LOOP =
  ' – korrigiert: **Soll ich daraus jetzt das Sharepic mit den beiden Routen und dem BA-Hinweis (19.11.2026) erstellen?** – eine Frage: **Soll ich daraus ein Sharepic mit den beiden LKW-Routen und dem Hinweis auf den Bauausschuss am 19.11.2026 machen?** – so, jetzt sauber, genau eine Frage: **Soll ich daraus ein Sharepic mit den beiden LKW-Routen und dem BA-Hinweis am 19.11.2026 erstellen?** – final: **Soll ich daraus ein Sharepic mit den beiden LKW-Routen (Plöner Str. → Eutiner Str., Lütjenburger Str. → Bahnhofstr.) und dem Hinweis auf den Bauausschuss am 19.11.2026 erstellen?** – ich halte mich an die Regel: **Soll ich daraus ein Sharepic mit den beiden LKW-Routen und dem Hinweis auf den Bauausschuss am 19.11.2026 erstellen?** – das ist die einzige Frage: Soll ich daraus ein Sharepic mit den beiden LKW-Routen und dem Hinweis auf den Bauausschuss am 19.11.2026 erstellen? – so steht es fest: **Soll ich daraus ein Sharepic mit den beiden LKW-Routen und dem BA-Hinweis (19.11.2026) machen?** – ich wiederhole mich nicht weiter, hier die eine Frage: **Soll ich daraus ein Sharepic mit den beiden LKW-Routen und dem Hinweis auf den Bauausschuss am 19.11.2026 erstellen?** – ENDE: **Soll ich daraus ein Sharepic mit den beiden LKW-Routen und dem BA-Hinweis 19.11.2026 erstellen?**';

/** Feed `text` in small deltas, the way a token stream arrives; the length at
 *  the first `true`, or Infinity. */
function firstFiringDelta(guard: DegenerationGuard, text: string, delta = 12): number {
  for (let len = delta; ; len += delta) {
    const at = Math.min(len, text.length);
    if (guard.check(text.slice(0, at))) return at;
    if (at === text.length) return Infinity;
  }
}

describe('createDegenerationGuard — repeated closing offer', () => {
  it('reads the live loop as healthy on every window metric (why this check exists)', () => {
    expect(isDegenerateSample(LIVE_OFFER_LOOP.slice(-2000))).toBe(false);
  });

  it('cuts the live loop right after the first offer, early and without a notice', () => {
    const text = LIVE_POST + LIVE_FIRST_OFFER + LIVE_OFFER_LOOP;
    const guard = createDegenerationGuard();
    const firedAt = firstFiringDelta(guard, text);
    // Within the third offer — not after forty-five of them.
    expect(firedAt).toBeLessThan(LIVE_POST.length + LIVE_FIRST_OFFER.length + 400);
    const streamed = text.slice(0, firedAt);
    const cut = guard.cutAt(streamed);
    expect(streamed.slice(0, cut)).toBe(LIVE_POST + LIVE_FIRST_OFFER);
    // What the cut removed is the offer again — the answer is complete.
    expect(trimDegenerate(streamed, cut)).toBe((LIVE_POST + LIVE_FIRST_OFFER).trimEnd());
  });

  it('keeps an emphasised first offer whole', () => {
    const offer = '**Soll ich daraus ein Sharepic mit dem Hinweis auf den Bauausschuss machen?**';
    const text = `${LIVE_POST}${offer} – korrigiert: ${offer} – final: ${offer} – ENDE: ${offer}`;
    const guard = createDegenerationGuard();
    const streamed = text.slice(0, firstFiringDelta(guard, text));
    expect(streamed.slice(0, guard.cutAt(streamed))).toBe(LIVE_POST + offer);
  });

  it('also catches an offer the model words as a statement', () => {
    const offer = 'Wenn du magst, mache ich dir daraus ein Sharepic zum Bauausschuss.';
    const text = `${LIVE_POST}${offer} Also: ${offer} Wirklich: ${offer} ${offer}`;
    const guard = createDegenerationGuard();
    const streamed = text.slice(0, firstFiringDelta(guard, text));
    expect(streamed.slice(0, guard.cutAt(streamed))).toBe(LIVE_POST + offer);
  });

  it('lets an offer stand that is restated once', () => {
    const text = `${LIVE_POST}${LIVE_FIRST_OFFER} Oder kürzer: Soll ich daraus ein Sharepic mit den beiden LKW-Routen machen?`;
    expect(firstFiringDelta(createDegenerationGuard(), text)).toBe(Infinity);
  });

  it('lets different offers in a row stand', () => {
    const text = `${LIVE_POST}Soll ich den Post noch kürzen? Soll ich ein paar Hashtags ergänzen? Soll ich eine englische Fassung für Bluesky schreiben?`;
    expect(firstFiringDelta(createDegenerationGuard(), text)).toBe(Infinity);
  });

  it('lets platform variants close on the same first-person line', () => {
    const variants = ['Instagram', 'Facebook', 'Mastodon', 'Bluesky'].map(
      (platform, i) =>
        `## ${platform}\n\n${variedProse(i)}${variedProse(i + 10)}\nKann ich am Samstag beim Infostand auf euch zählen?\n\n`
    );
    expect(firstFiringDelta(createDegenerationGuard(), variants.join(''))).toBe(Infinity);
  });

  it('ignores a first-person line that offers nothing', () => {
    const line = 'Ich kann es kaum erwarten, euch alle am Samstag zu sehen!';
    const text = `${LIVE_POST}${line} ${line} ${line}`;
    expect(firstFiringDelta(createDegenerationGuard(), text)).toBe(Infinity);
  });
});

// Live 13.12.2026 (#6568): "own lols own lols …" after a sharepic call, watched
// for ~8.000 chars because letters waited for DEGEN_MIN_LENGTH.
describe('createDegenerationGuard — tiny-vocabulary loop', () => {
  const POST = 'Hier ist dein Sharepic zum dritten Advent aus Detmold. ';

  it('fires well below DEGEN_MIN_LENGTH on a two-word periodic loop', () => {
    const t = POST + repeatTo('own lols ', 6000);
    const g = createDegenerationGuard();
    const len = firstFiringLength(g, t);
    expect(len).toBeLessThan(2500);
    expect(trimDegenerate(t.slice(0, len), g.cutAt(t.slice(0, len)))).toBe(POST.trim());
  });

  it('counts no word the window cuts in half', () => {
    // The 1000-char window starts inside "owns" and the stream stops inside it.
    expect(isTinyVocabularyLoop('owns lols cats zaps '.repeat(80) + 'ow')).toBe(true);
  });

  it('does not fire on a Ja/Nein list with real prose around it', () => {
    const t = variedProse(1) + variedProse(2) + repeatTo('Ja Nein ', 1000) + variedProse(3);
    expect(firstFiringLength(createDegenerationGuard(), t)).toBe(Infinity);
  });

  it('does not fire on a Ja/Nein table', () => {
    const t = variedProse(1) + repeatTo('| Ja | Nein |\n', 1500);
    expect(firstFiringLength(createDegenerationGuard(), t)).toBe(Infinity);
  });

  it('does not fire on a healthy answer of the same length', () => {
    const t = Array.from({ length: 12 }, (_, i) => variedProse(i)).join('');
    expect(firstFiringLength(createDegenerationGuard(), t)).toBe(Infinity);
  });
});
