/**
 * Stage A' of the KI-Schnitt highlights: the model reads a long transcript in
 * windows and proposes scored clip candidates (from/to unit, title, reason).
 *
 * Only unit ids and ordering are checked here. Boundaries, durations and
 * overlap resolution belong to the pure checks that consume these candidates.
 * A window that stays invalid after the repair turn loses its invalid items,
 * not the whole window; a model that fails everywhere throws.
 */
import {
  type VideoAiHighlightRatings,
  videoAiHighlightRatingsSchema,
} from '@gruenerator/contracts';

import { createLogger } from '../../../utils/logger.js';
import { aiObject } from '../../ai/generate.js';
import { type CutBrief } from '../decideCut.js';
import { isClickbait } from '../hookTitles.js';
import { videoAiPrompt } from '../prompts.js';
import { type TranscriptUnit } from '../transcriptUnits.js';

import { type DurationProfile, profileFor } from './checkHighlights.js';

const log = createLogger('VideoAiHighlights');

export interface HighlightCandidate {
  fromUnit: string;
  toUnit: string;
  titel: string;
  grund: string;
  score: number;
  /** Shown beside the score; null when the model left it out or got it wrong. */
  bewertung: VideoAiHighlightRatings | null;
}

/** Gemma's comfortable reading window (spike), in characters of rendered lines. */
export const WINDOW_MAX_CHARS = 12_000;
export const WINDOW_OVERLAP = 0.15;
const TITLE_MAX = 80;
const REASON_MAX = 200;

/**
 * `mm:ss`, and `h:mm:ss` from one hour on — the two-colon form cannot be
 * mistaken for minutes:seconds in a long video.
 */
export function formatUnitTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`;
}

export function unitLine(unit: TranscriptUnit): string {
  return `${unit.id}|${formatUnitTime(unit.start)}|${unit.text.replace(/\s+/g, ' ').trim()}`;
}

export interface TranscriptWindow {
  /** Indexes into the units array, from inclusive, to exclusive. */
  from: number;
  to: number;
  text: string;
}

/**
 * Greedy windows of at most `maxChars` (a single longer line gets its own),
 * each starting where the previous one's last ~15 % of characters begin,
 * aligned to whole lines. Every unit lands in at least one window.
 */
export function buildWindows(
  units: readonly TranscriptUnit[],
  maxChars: number = WINDOW_MAX_CHARS,
  overlap: number = WINDOW_OVERLAP
): TranscriptWindow[] {
  const lines = units.map((u) => unitLine(u));
  const size = (i: number) => lines[i].length + 1;
  const windows: TranscriptWindow[] = [];
  let from = 0;

  while (from < lines.length) {
    let to = from;
    let chars = 0;
    while (to < lines.length && (to === from || chars + size(to) <= maxChars)) {
      chars += size(to);
      to += 1;
    }
    windows.push({ from, to, text: lines.slice(from, to).join('\n') });
    if (to >= lines.length) break;

    // Step back over ~overlap of this window, but always make progress.
    let back = to;
    let kept = 0;
    while (back > from + 1 && kept < chars * overlap) {
      back -= 1;
      kept += size(back);
    }
    from = back > from ? back : to;
  }
  return windows;
}

function systemPrompt(locale: CutBrief['locale']): string {
  const prompt = videoAiPrompt('highlights.md');
  if (locale !== 'de-AT') return prompt;
  return (
    `${prompt}\n## LÄNDERKONTEXT: ÖSTERREICH\n\n` +
    'Die Sprechenden verwenden österreichisches Deutsch und österreichische Ämter und Gremien ' +
    '(Nationalrat, Landtag, Obfrau/Obmann, Klubobfrau/Klubobmann). Ansagen wie „Zu Wort gemeldet ist …“ ' +
    'oder „Ich erteile das Wort …“ sind Grenzen wie jede andere Ansage der Sitzungsleitung.\n'
  );
}

const RATINGS = videoAiHighlightRatingsSchema.shape.einstieg.options;

const TOOL_SCHEMA = {
  type: 'object',
  properties: {
    clips: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          fromUnit: { type: 'string', description: 'Satz-ID, mit der der Clip beginnt' },
          toUnit: {
            type: 'string',
            description: 'Satz-ID, mit der der Clip endet (einschließlich)',
          },
          titel: { type: 'string', description: 'Sachlich, höchstens 80 Zeichen' },
          grund: { type: 'string', description: 'Höchstens 200 Zeichen' },
          score: { type: 'number', description: '0 bis 1: wie gut der Clip für sich steht' },
          bewertung: {
            type: 'object',
            description: 'Je stark, mittel oder schwach',
            properties: {
              einstieg: { type: 'string', enum: [...RATINGS] },
              aussage: { type: 'string', enum: [...RATINGS] },
              verstaendlich: { type: 'string', enum: [...RATINGS] },
            },
            required: ['einstieg', 'aussage', 'verstaendlich'],
          },
        },
        required: ['fromUnit', 'toUnit', 'titel', 'grund', 'score', 'bewertung'],
      },
    },
  },
  required: ['clips'],
};

function buildPrompt(brief: CutBrief, window: TranscriptWindow, profile: DurationProfile): string {
  return [
    '# Briefing',
    `Thema: ${brief.topic ?? 'nicht angegeben – erschließe es aus dem Transkript'}`,
    brief.hints ? `Hinweise: ${brief.hints}` : null,
    `Clip-Länge: mindestens ${profile.minClipSeconds} Sekunden, Ziel ${profile.targetMinSeconds} bis ${profile.targetMaxSeconds} Sekunden, höchstens ${profile.maxClipSeconds} Sekunden. Clips unter ${profile.minClipSeconds} Sekunden werden verworfen; erweitere sie lieber um den Kontext davor und danach.`,
    '',
    '# Transkript-Ausschnitt',
    window.text,
  ]
    .filter((l): l is string => l !== null)
    .join('\n');
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/**
 * Items of one answer: the valid ones, plus an error per invalid one. A
 * missing `clips` array is an error for the whole answer.
 */
function checkAnswer(
  raw: unknown,
  order: ReadonlyMap<string, number>
): { clips: HighlightCandidate[]; errors: string[] } | { fatal: string } {
  const list = (raw as { clips?: unknown } | null)?.clips;
  if (!Array.isArray(list)) return { fatal: 'Antwort braucht ein Feld "clips" (Liste).' };

  const clips: HighlightCandidate[] = [];
  const errors: string[] = [];
  list.forEach((item: unknown, i) => {
    const o = (item ?? {}) as Record<string, unknown>;
    const fromUnit = str(o.fromUnit);
    const toUnit = str(o.toUnit);
    const titel = str(o.titel);
    const grund = str(o.grund);
    const score = typeof o.score === 'number' && Number.isFinite(o.score) ? o.score : null;
    const where = `Clip ${i + 1}`;

    if (!fromUnit || !toUnit || !titel || !grund || score === null) {
      errors.push(`${where}: fromUnit, toUnit, titel, grund und score sind Pflicht.`);
      return;
    }
    const a = order.get(fromUnit);
    const b = order.get(toUnit);
    if (a === undefined)
      return void errors.push(`${where}: unbekannte Satz-ID fromUnit "${fromUnit}".`);
    if (b === undefined)
      return void errors.push(`${where}: unbekannte Satz-ID toUnit "${toUnit}".`);
    if (a > b) {
      return void errors.push(`${where}: fromUnit "${fromUnit}" liegt nach toUnit "${toUnit}".`);
    }
    if (titel.length > TITLE_MAX) {
      return void errors.push(
        `${where}: titel hat ${titel.length} Zeichen, höchstens ${TITLE_MAX}.`
      );
    }
    if (isClickbait(titel)) {
      return void errors.push(
        `${where}: titel "${titel}" ist reißerisch. Schreibe ihn sachlich, ohne Ausrufe und Lockrufe.`
      );
    }
    clips.push({
      fromUnit,
      toUnit,
      titel,
      grund: grund.slice(0, REASON_MAX),
      score: Math.min(1, Math.max(0, score)),
      // Display only: a missing or malformed rating never costs the clip a repair turn.
      bewertung: videoAiHighlightRatingsSchema.safeParse(o.bewertung).data ?? null,
    });
  });
  return { clips, errors };
}

async function askWindow(
  input: { brief: CutBrief; locale: CutBrief['locale'] },
  profile: DurationProfile,
  window: TranscriptWindow,
  order: ReadonlyMap<string, number>
): Promise<HighlightCandidate[]> {
  const result = await aiObject<HighlightCandidate[]>({
    lane: 'video_ai',
    system: systemPrompt(input.locale),
    prompt: buildPrompt(input.brief, window, profile),
    toolName: 'clips_vorschlagen',
    toolDescription: 'Schlägt eigenständige Clips aus dem Transkript-Ausschnitt vor.',
    schema: TOOL_SCHEMA,
    temperature: 0.2,
    maxOutputTokens: 4000,
    timeoutMs: 180_000,
    maxAttemptMs: 60_000,
    attempts: 2,
    label: 'video_ai_highlights',
    validate: (raw, attempt, attempts) => {
      const checked = checkAnswer(raw, order);
      if ('fatal' in checked) return { ok: false, error: checked.fatal };
      // First attempt: send every violation back. Last attempt: keep what is valid.
      if (checked.errors.length > 0 && attempt < attempts) {
        return { ok: false, error: checked.errors.join('\n') };
      }
      return { ok: true, value: checked.clips };
    },
  });
  if (!result.ok) throw result.cause ?? new Error(result.error);
  return result.data;
}

/** Same range from two overlapping windows collapses to the higher score. */
function mergeCandidates(all: readonly HighlightCandidate[]): HighlightCandidate[] {
  const byRange = new Map<string, HighlightCandidate>();
  for (const c of all) {
    const key = `${c.fromUnit}>${c.toUnit}`;
    const seen = byRange.get(key);
    if (!seen || c.score > seen.score) byRange.set(key, c);
  }
  return [...byRange.values()];
}

export async function findHighlights(input: {
  units: TranscriptUnit[];
  brief: CutBrief;
  locale: 'de-DE' | 'de-AT';
}): Promise<HighlightCandidate[]> {
  const order = new Map(input.units.map((u, i) => [u.id, i]));
  const windows = buildWindows(input.units);
  let total = 0;
  for (const u of input.units) if (u.end > total) total = u.end;
  const profile = profileFor(total);
  const found: HighlightCandidate[] = [];
  let failures = 0;
  let lastError: unknown = null;

  for (const [i, window] of windows.entries()) {
    try {
      found.push(...(await askWindow(input, profile, window, order)));
    } catch (error) {
      failures += 1;
      lastError = error;
      log.warn(`window ${i + 1}/${windows.length} dropped: ${(error as Error).message}`);
    }
  }
  if (windows.length > 0 && failures === windows.length) {
    throw lastError instanceof Error ? lastError : new Error('highlight model failed');
  }
  return mergeCandidates(found);
}
