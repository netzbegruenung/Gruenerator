/**
 * Does the order say this about the person who speaks on the sharepic?
 *
 * A carousel in the first person tells other people's story as the speaker's
 * own: „Wer im Krankenhaus Spätschicht hat …“ became „Im Krankenhaus habe ich
 * Spätschicht“ next to a councillor's portrait (22.12.2026, one run in three,
 * also with a prompt rule against it). The picture review and a review of the
 * texts alone both missed it, so every „ich“ is held against the order.
 * Opinions, demands and introductions are the speaker's to make.
 *
 * It runs once on the accepted draft and rewrites only the sentences concerned.
 * As a repair turn of the draft it came too late: other checks used up the
 * turns, and the last attempt passes unchecked.
 *
 * Measured 22.12.2026 on 33 sentences (14 invented): Mistral 5 Flash found all
 * and flagged nothing else, in four runs. The decision model behind
 * `figureClaims.ts` got 11–13 of the first 20 with three phrasings — it takes
 * „ich“ for proof.
 *
 * Fail-open: an outage or an unusable answer keeps the draft.
 */
import { sharepicSpecSchema, type SharepicItem, type SharepicSpec } from '@gruenerator/contracts';
import {
  GEMMA_31B_ON_MELIOUS_SPEED,
  sharepicModelFor,
  type ModelRef,
} from '@gruenerator/core/models';

import { createLogger } from '../../utils/logger.js';
import { aiObject } from '../ai/generate.js';

import { digits, NUMBER } from './briefFacts.js';

const log = createLogger('sharepicCreator:firstPersonClaims');

const FIRST_PERSON = /(?<!\p{L})(?:ich|mich|mir|mein(?:e[mnrs]?)?)(?!\p{L})/iu;
/** Joins a headline's lines, which are one sentence, for the model. */
const LINE = ' / ';

const FIND = `Du prüfst Sätze in der Ich-Form auf einem Sharepic gegen den Auftrag. Ein Satz ist angedichtet, wenn er der sprechenden Person eigene Arbeit, eigenen Alltag oder ein eigenes Erlebnis zuschreibt, das der Auftrag nur über andere Menschen oder allgemein („wer …“) erzählt oder gar nicht. Meinung, Forderung, Einsatz, Antrag und Vorstellung sind nicht angedichtet – außer es steckt so eine Zuschreibung darin („Ich fordere mehr Kitas, damit ich arbeiten kann“, wenn der Auftrag das über andere Eltern sagt). Nenne die Nummern der angedichteten Sätze, sonst eine leere Liste.`;

const REWRITE = `Diese Sätze auf einem Sharepic schreiben der sprechenden Person etwas zu, das der Auftrag über andere Menschen oder allgemein sagt. Schreib jeden Satz neu: Er steht allein auf der Slide, ist deshalb immer ein vollständiger Satz („Wer Spätschicht hat, kommt nicht heim.“, nie „Wer Spätschicht hat.“) und sagt, was der Auftrag sagt, und zwar über die Menschen, von denen er es sagt („Wer …“, „alle, die …“). Jede Zuschreibung ändert sich, auch in einem Wunsch („Ich will heimkommen“ wird „Ich will, dass alle heimkommen“). „Ich“ bleibt nur für Meinung, Forderung und Vorstellung der Person. Jede Fassung ist höchstens so lang wie der alte Satz und behält Zeilenwechsel („ / “) und Auszeichnungen (**…**, ==…==, ++…++). Keine Zahl, die nicht im Auftrag steht. satz1 ist die neue Fassung von Satz 1 und so weiter.`;

const numbered = (texts: readonly string[]) => texts.map((t, i) => `${i + 1}. ${t}`).join('\n');

/** One answer in the shape of `properties`, or null when no model has a usable one. */
async function ask<T extends Record<string, unknown>>(call: {
  pinned: ModelRef;
  system: string;
  source: string;
  texts: readonly string[];
  properties: Record<string, object>;
  usable: (value: unknown) => boolean;
}): Promise<T | null> {
  const keys = Object.keys(call.properties);
  const result = await aiObject<T>({
    lane: 'sharepic_creator',
    pinned: call.pinned,
    system: call.system,
    prompt: `Auftrag:\n${call.source}\n\nSätze:\n${numbered(call.texts)}`,
    toolName: 'ergebnis_abgeben',
    toolDescription: 'Gib das Ergebnis ab.',
    schema: {
      type: 'object',
      properties: call.properties,
      required: keys,
      additionalProperties: false,
    },
    validate: (input) => {
      const missing = keys.filter((key) => !call.usable((input as T | null)?.[key]));
      return missing.length
        ? { ok: false, error: `Es fehlt: ${missing.join(', ')}.` }
        : { ok: true, value: input as T };
    },
    attempts: 2,
    maxOutputTokens: 1_000,
    timeoutMs: 12_000,
    label: 'sharepicCreator:firstPerson',
  });
  if (!result.ok) log.warn(`check skipped: ${result.error}`);
  return result.ok ? result.data : null;
}

/** A headline line longer than this gets the whole headline wrapped anew. */
const LINE_MAX = 18;
const MARK = /\*\*|==|\+\+/g;

function headlineLines(text: string): string[] {
  // Only the spaced slash is a break: „24/7“ is not.
  const lines = text.split(/\s+\/\s+/).map((line) => line.trim());
  const fits = (line: string) =>
    line.replace(MARK, '').length <= LINE_MAX && (line.match(MARK)?.length ?? 0) % 2 === 0;
  if (lines.every(fits)) return lines;
  // Without the marks: one torn apart by a line break would show on the slide.
  return lines
    .join(' ')
    .replace(MARK, '')
    .split(/\s+/)
    .reduce<string[]>((out, word) => {
      const last = out.at(-1);
      if (last !== undefined && last.length + 1 + word.length <= LINE_MAX)
        out[out.length - 1] = `${last} ${word}`;
      else out.push(word);
      return out;
    }, []);
}

/** The bare wording, to find a sentence of the draft in the order. */
const wording = (text: string) =>
  text
    .replace(MARK, '')
    .replaceAll(LINE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?]+$/, '')
    .toLowerCase();

type Rewrite = (text: string) => string;

/** Every text of an item through `rewrite`, in reading order. */
function mapTexts(item: SharepicItem, rewrite: Rewrite): SharepicItem {
  // A quote is the person's own wording, checked against the order elsewhere.
  if (item.type === 'zitat' || item.type === 'frage') return item;
  if (item.type === 'headline') {
    const before = item.lines.join(LINE);
    const after = rewrite(before);
    if (after === before) return item;
    const lines = headlineLines(after);
    // `akzent` points at lines; with other lines it would mark the wrong words.
    const { akzent, ...rest } = item;
    return {
      ...rest,
      lines,
      ...(lines.length === item.lines.length && akzent != null && { akzent }),
    };
  }
  const walk = (value: unknown): unknown =>
    typeof value === 'string'
      ? rewrite(value)
      : Array.isArray(value)
        ? value.map(walk)
        : value && typeof value === 'object'
          ? Object.fromEntries(Object.entries(value).map(([key, v]) => [key, walk(v)]))
          : value;
  // Same shape, other strings; the schema judges the result below.
  return walk(item) as SharepicItem;
}

const mapSpec = (spec: SharepicSpec, rewrite: Rewrite): SharepicSpec => ({
  ...spec,
  slides: spec.slides.map((slide) => ({
    ...slide,
    items: slide.items.map((item) => mapTexts(item, rewrite)),
  })),
});

/** Those of the speaker's sentences that the order says about others, or not at all. */
export async function inventedFirstPerson(
  texts: readonly string[],
  source: string
): Promise<string[]> {
  const answer = await ask<{ angedichtet: unknown[] }>({
    // The measured one, whichever model drafts.
    pinned: sharepicModelFor('mistral-flash').ref,
    system: FIND,
    source,
    texts,
    properties: { angedichtet: { type: 'array', items: { type: 'integer' } } },
    usable: Array.isArray,
  });
  const found = new Set(answer?.angedichtet.map(Number));
  return texts.filter((_, i) => found.has(i + 1));
}

/** The draft without other people's lives in the speaker's mouth; `spec` itself when there are none. */
export async function withoutInventedFirstPerson(
  spec: SharepicSpec,
  source: string
): Promise<SharepicSpec> {
  const texts: string[] = [];
  const order = wording(source);
  mapSpec(spec, (text) => {
    // What the order says word for word is not invented.
    if (FIRST_PERSON.test(text) && !order.includes(wording(text))) texts.push(text);
    return text;
  });
  if (!texts.length) return spec;
  try {
    const invented = await inventedFirstPerson(texts, source);
    if (!invented.length) return spec;
    const rewritten = await ask<Record<string, string>>({
      // Flash found the sentences but often returned nothing here; Gemma wrote them well.
      pinned: GEMMA_31B_ON_MELIOUS_SPEED,
      system: REWRITE,
      source,
      texts: invented,
      // A field per sentence: in a list the fallback host split them at every comma.
      properties: Object.fromEntries(
        invented.map((_, i) => [`satz${i + 1}`, { type: 'string' }] as const)
      ),
      usable: (value) => typeof value === 'string' && value.trim() !== '',
    });
    if (!rewritten) return spec;
    const known = new Set((source.match(NUMBER) ?? []).map(digits));
    // One by one: a sentence too long for its place must not keep the others.
    let next = spec;
    for (const [i, before] of invented.entries()) {
      const answer = rewritten[`satz${i + 1}`]!.replace(/^[\s"„`]+|[\s"“`]+$/gu, '');
      // Only a headline has lines to break.
      const after = before.includes(LINE) ? answer : answer.replaceAll(LINE, ' ');
      if (!after || after === before) continue;
      const figures = (after.match(NUMBER) ?? []).every((n) => known.has(digits(n)));
      const tried = sharepicSpecSchema.safeParse(
        mapSpec(next, (text) => (text === before ? after : text))
      );
      const fits = figures && tried.success;
      if (fits) next = tried.data;
      log.info(`invented: "${before}" → "${after}"${fits ? '' : ' (does not fit, kept)'}`);
    }
    return next;
  } catch (error) {
    log.warn(`check skipped: ${(error as Error).message}`);
  }
  return spec;
}
