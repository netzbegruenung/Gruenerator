/**
 * Pure checks between the model's highlight candidates and the stored highlights:
 * sentence boundaries, trailing questions, durations, duplicates, final selection.
 *
 * Rules ported from AutoClip (MIT licence, zhouxiaoka/autoclip):
 * `backend/services/studio/boundaries.py` (end at a sentence end, a question in the last 20 s
 * without 12 s of answer is cut, start may move back 20 s, end forward 25 s) and
 * `backend/pipeline/quality.py` `profile_for` (duration profile by source length).
 * Differences: works on transcript units instead of subtitle cues, adds chair announcements
 * (party conventions, parliaments) as hard boundaries, and a hard maximum from the KI-Schnitt limit.
 *
 * Pure: no I/O, no clocks.
 */
import { createHash } from 'node:crypto';

import { VIDEO_AI_LIMITS, type VideoAiHighlight } from '@gruenerator/contracts';

import { type TranscriptUnit } from '../transcriptUnits.js';

import { type HighlightCandidate } from './findHighlights.js';

/** Start may move back this far to reach a sentence start (seconds). */
export const SNAP_BACK_SECONDS = 20;
/** End may move forward this far to reach a sentence end (seconds). */
export const SNAP_FORWARD_SECONDS = 25;
/** A question this close to the end needs an answer after it, else the end moves before it. */
export const QUESTION_WINDOW_SECONDS = 20;
export const MIN_ANSWER_SECONDS = 12;
/** Candidates below this score are only taken to reach the profile minimum. */
export const SCORE_THRESHOLD = 0.7;
/** Overlap above this share of the shorter range makes the lower-scored one a duplicate. */
export const DUPLICATE_OVERLAP = 0.5;
/** Stage A cuts at most `maxTargetSeconds`; this much slack is allowed on a proposal. */
export const HARD_MAX_SLACK_SECONDS = 60;
export const HARD_MAX_SECONDS = VIDEO_AI_LIMITS.maxTargetSeconds + HARD_MAX_SLACK_SECONDS;

export interface DurationProfile {
  minClipSeconds: number;
  /** Already capped by `HARD_MAX_SECONDS`. */
  maxClipSeconds: number;
  targetMinSeconds: number;
  targetMaxSeconds: number;
  minCount: number;
  maxCount: number;
}

/** A candidate whose range is resolved to source seconds. */
export interface RangedCandidate extends HighlightCandidate {
  start: number;
  end: number;
}

export function profileFor(totalSeconds: number): DurationProfile {
  const cap = (n: number) => Math.min(n, HARD_MAX_SECONDS);
  if (totalSeconds < 8 * 60) {
    return {
      minClipSeconds: 10,
      maxClipSeconds: cap(150),
      targetMinSeconds: 30,
      targetMaxSeconds: 90,
      minCount: 2,
      maxCount: 6,
    };
  }
  if (totalSeconds < 30 * 60) {
    return {
      minClipSeconds: 45,
      maxClipSeconds: cap(300),
      targetMinSeconds: 60,
      targetMaxSeconds: 180,
      minCount: 3,
      maxCount: 10,
    };
  }
  const hours = totalSeconds / 3600;
  return {
    minClipSeconds: 90,
    maxClipSeconds: cap(480),
    targetMinSeconds: 120,
    targetMaxSeconds: cap(360),
    minCount: 3,
    maxCount: Math.max(12, Math.ceil(16 * hours)),
  };
}

// Speaker calls and presidium announcements. Kept deliberately small; they read what the
// transcript says, so umlauts may appear as ae/oe/ue.
const CHAIR_PATTERNS: readonly RegExp[] = [
  /\bdas wort hat\b/i,
  /\bich erteile\b[^.!?]{0,40}\bwort\b/i,
  /\bzu wort gemeldet (?:ist|hat sich)\b/i,
  /\bn(?:ä|ae)chste[rn]? (?:redner|rednerin)\b/i,
  /\bvielen dank\b[^.!?]{0,40}\bals n(?:ä|ae)chste[rsn]?\b/i,
  /\bich rufe (?:den )?(?:tagesordnungspunkt|punkt)\b/i,
];

export function isChairAnnouncement(text: string): boolean {
  return CHAIR_PATTERNS.some((re) => re.test(text));
}

const SENTENCE_END = /[.?!…]["“”»«']?\s*$/;
const QUESTION_END = /\?["“”»«']?\s*$/;

function endsSentence(unit: TranscriptUnit): boolean {
  return SENTENCE_END.test(unit.text);
}

function indexOfUnit(units: readonly TranscriptUnit[], id: string): number {
  return units.findIndex((u) => u.id === id);
}

function ranged(
  c: HighlightCandidate,
  units: readonly TranscriptUnit[],
  from: number,
  to: number
): RangedCandidate {
  return {
    ...c,
    fromUnit: units[from].id,
    toUnit: units[to].id,
    start: units[from].start,
    end: units[to].end,
  };
}

/**
 * Resolves the candidate's units to seconds and moves its boundaries to sentences: start back
 * up to 20 s to a sentence start, end forward up to 25 s to a sentence end. A chair announcement
 * is a hard boundary in both directions. Null for unknown units, a backwards range, or a range
 * that only consists of announcements.
 */
export function snapToSentences(
  candidate: HighlightCandidate,
  units: readonly TranscriptUnit[]
): RangedCandidate | null {
  let from = indexOfUnit(units, candidate.fromUnit);
  let to = indexOfUnit(units, candidate.toUnit);
  if (from < 0 || to < 0 || from > to) return null;

  while (from <= to && isChairAnnouncement(units[from].text)) from++;
  if (from > to) return null;
  for (let i = from + 1; i <= to; i++) {
    if (isChairAnnouncement(units[i].text)) {
      to = i - 1;
      break;
    }
  }

  const anchorStart = units[from].start;
  let start = from;
  while (start > 0) {
    const prev = units[start - 1];
    if (endsSentence(prev) || isChairAnnouncement(prev.text)) break;
    if (anchorStart - prev.start > SNAP_BACK_SECONDS) {
      start = from;
      break;
    }
    start--;
  }

  const anchorEnd = units[to].end;
  let end = to;
  while (end < units.length - 1 && !endsSentence(units[end])) {
    const next = units[end + 1];
    if (isChairAnnouncement(next.text)) break;
    if (next.end - anchorEnd > SNAP_FORWARD_SECONDS) {
      end = to;
      break;
    }
    end++;
  }

  return ranged(candidate, units, start, end);
}

/**
 * A question in the last 20 s of the range with less than 12 s of answer after it addresses the
 * next person: the end moves before it. Repeats while the new end ends on such a question.
 * Null when nothing is left.
 */
export function dropTrailingQuestion(
  candidate: RangedCandidate,
  units: readonly TranscriptUnit[]
): RangedCandidate | null {
  const from = indexOfUnit(units, candidate.fromUnit);
  let to = indexOfUnit(units, candidate.toUnit);
  if (from < 0 || to < 0 || from > to) return null;

  for (;;) {
    const end = units[to].end;
    let question = -1;
    for (let i = from; i <= to; i++) {
      if (units[i].end >= end - QUESTION_WINDOW_SECONDS && QUESTION_END.test(units[i].text)) {
        if (end - units[i].end < MIN_ANSWER_SECONDS) {
          question = i;
          break;
        }
      }
    }
    if (question < 0) return ranged(candidate, units, from, to);
    to = question - 1;
    if (to < from) return null;
  }
}

function overlapSeconds(a: RangedCandidate, b: RangedCandidate): number {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
}

/**
 * Overlapping or nested ranges: when they share more than half of the shorter one, the higher
 * score stays. Smaller overlaps stay as they are (two clips may share a sentence).
 */
export function dedupe(candidates: readonly RangedCandidate[]): RangedCandidate[] {
  const byScore = [...candidates].sort((a, b) => b.score - a.score || a.start - b.start);
  const kept: RangedCandidate[] = [];
  for (const c of byScore) {
    const duplicate = kept.some((k) => {
      const shorter = Math.min(c.end - c.start, k.end - k.start);
      return shorter > 0 && overlapSeconds(c, k) / shorter > DUPLICATE_OVERLAP;
    });
    if (!duplicate) kept.push(c);
  }
  return kept;
}

/**
 * Drops ranges outside the profile's durations (after snapping), keeps score >= 0.7 up to the
 * profile maximum and fills from below the threshold (by score) up to the profile minimum.
 * Sorted by score.
 */
export function selectFinal(
  candidates: readonly RangedCandidate[],
  profile: DurationProfile
): RangedCandidate[] {
  const fitting = candidates
    .filter((c) => {
      const length = c.end - c.start;
      return (
        c.start < c.end && length >= profile.minClipSeconds && length <= profile.maxClipSeconds
      );
    })
    .sort((a, b) => b.score - a.score || a.start - b.start);

  const strong = fitting.filter((c) => c.score >= SCORE_THRESHOLD);
  const weak = fitting.filter((c) => c.score < SCORE_THRESHOLD);
  const picked = strong.slice(0, profile.maxCount);
  for (const c of weak) {
    if (picked.length >= profile.minCount) break;
    picked.push(c);
  }
  return picked;
}

/** Stable per range, so a re-run addresses the same highlight by the same id (≤ 40 chars). */
function highlightId(fromUnit: string, toUnit: string): string {
  return `h${createHash('sha1').update(`${fromUnit}|${toUnit}`).digest('hex').slice(0, 12)}`;
}

export function checkHighlights(
  candidates: readonly HighlightCandidate[],
  units: readonly TranscriptUnit[],
  options: { source: VideoAiHighlight['source'] }
): VideoAiHighlight[] {
  if (units.length === 0) return [];
  const total = Math.max(...units.map((u) => u.end));
  const profile = profileFor(total);

  const checked: RangedCandidate[] = [];
  for (const c of candidates) {
    const snapped = snapToSentences(c, units);
    const trimmed = snapped ? dropTrailingQuestion(snapped, units) : null;
    if (trimmed) checked.push(trimmed);
  }

  return selectFinal(dedupe(checked), profile).map((c) => ({
    id: highlightId(c.fromUnit, c.toUnit),
    fromUnit: c.fromUnit,
    toUnit: c.toUnit,
    start: c.start,
    end: c.end,
    titel: c.titel.trim().slice(0, 80),
    grund: c.grund.trim().slice(0, 200),
    score: Math.min(1, Math.max(0, c.score)),
    source: options.source,
    childProjectId: null,
  }));
}
