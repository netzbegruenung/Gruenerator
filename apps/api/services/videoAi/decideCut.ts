/**
 * Stage A of the KI-Schnitt: which units, in which order.
 *
 * Measured 2026-11-10 on synthetic raw takes (spike, section 5): with
 * reasoning, Gemma picked the right takes in every set, including a statement
 * the speaker explicitly withdrew; without reasoning it chose the same units
 * but pushed the introduction behind the content or dropped it. Reasoning is
 * therefore on (8–11 s, 1–3.5k reasoning tokens).
 *
 * The model's answer passes through validateEdl before anyone sees it; a
 * violation goes back verbatim as the repair turn.
 */
import { type VideoAiEdl, type VideoAiFormat, type VideoAiScene } from '@gruenerator/contracts';
import { z } from 'zod';

import { aiObject } from '../ai/generate.js';

import { renderFootageBrief, type BriefClip } from './footageBrief.js';
import { videoAiPrompt } from './prompts.js';
import { type TakeGroup } from './takeGroups.js';
import { type TranscriptUnit } from './transcriptUnits.js';
import { validateEdl, type ValidationAsset, type ValidationResult } from './validateEdl.js';

/** Without a target the cut still may not run on and on. */
export const DEFAULT_MAX_SECONDS = 90;

export interface CutBrief {
  /** What the video is about, in the person's words; null = read it from the transcript. */
  topic: string | null;
  format: VideoAiFormat;
  /** Null = as short as the content allows. */
  target: { minSeconds: number; maxSeconds: number } | null;
  /** Free notes for the cut ("Vorstellung weglassen, Bauchbinde reicht"). */
  hints: string | null;
  locale: 'de-DE' | 'de-AT';
}

export interface CutInput {
  brief: CutBrief;
  clips: readonly BriefClip[];
  units: ReadonlyMap<string, TranscriptUnit>;
  takes: readonly TakeGroup[];
  assets: readonly ValidationAsset[];
}

export interface CutDecision {
  unitIds: string[];
  /** The same sentences in named scenes. */
  scenes?: VideoAiScene[];
  /** Unit id → short reason, for the "Rausgeschnitten" list. */
  omitted: Record<string, string>;
  rationale: string;
  validation: Extract<ValidationResult, { ok: true }>;
}

function systemPrompt(locale: CutBrief['locale']): string {
  const prompt = videoAiPrompt('schnitt.md');
  if (locale !== 'de-AT') return prompt;
  return (
    `${prompt}\n## LÄNDERKONTEXT: ÖSTERREICH\n\n` +
    'Die Person spricht österreichisches Deutsch. Neuansätze klingen oft wie „na, anders“ oder ' +
    '„passt, nochmal“; behandle sie wie jede andere Selbstanweisung.\n'
  );
}

/** `videoAiSceneSchema.name`; the scene cards have room for less. */
const SCENE_NAME_MAX = 40;

const answerSchema = z.object({
  szenen: z
    .array(z.object({ name: z.string().trim().min(1), segmente: z.array(z.string()).min(1) }))
    .min(1),
  ausgelassen: z
    .array(z.object({ id: z.string(), grund: z.string() }))
    .nullish()
    .transform((v) => v ?? []),
  begruendung: z.string().nullish(),
});

/** Loose on purpose: strictness lives in `validate` (see AiObjectCall.schema). */
const TOOL_SCHEMA = {
  type: 'object',
  properties: {
    szenen: {
      type: 'array',
      description: 'Die Szenen in der Reihenfolge des fertigen Videos',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Ein bis drei Wörter' },
          segmente: {
            type: 'array',
            items: { type: 'string' },
            description: 'Satz-IDs (z. B. "c1.s5") in der Reihenfolge des fertigen Videos',
          },
        },
        required: ['name', 'segmente'],
      },
    },
    ausgelassen: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, grund: { type: 'string' } },
        required: ['id', 'grund'],
      },
    },
    begruendung: {
      type: 'string',
      description:
        'Höchstens zwei Sätze an die Person, die das Video macht: was in dem Reel vorkommt. ' +
        'Alltagswörter, „Einstieg“ statt „Hook“',
    },
  },
  required: ['szenen', 'ausgelassen'],
};

export function buildCutPrompt(input: CutInput): string {
  const { brief } = input;
  const footage = renderFootageBrief(input.clips, [...input.units.values()], input.takes);
  return [
    '# Briefing',
    `Thema: ${brief.topic ?? 'nicht angegeben – erschließe es aus dem Material'}`,
    `Format: ${brief.format}`,
    brief.target
      ? `Ziellänge: ${brief.target.minSeconds}–${brief.target.maxSeconds} s`
      : `Ziellänge: keine Vorgabe. So knapp, wie es die Kernaussagen erlauben; höchstens ${DEFAULT_MAX_SECONDS} s.`,
    brief.hints ? `Hinweise: ${brief.hints}` : null,
    '',
    '# Rohmaterial',
    footage,
  ]
    .filter((l): l is string => l !== null)
    .join('\n');
}

/** The plan Stage A produces: segments only, everything else is Stage B. */
function cutOnlyEdl(unitIds: readonly string[], format: VideoAiFormat): VideoAiEdl {
  return {
    version: 1,
    format,
    segments: unitIds.map((unitId) => ({ unitId })),
    captions: { enabled: true },
    overlays: [],
  };
}

export async function decideCut(
  input: CutInput,
  signal: AbortSignal | null = null
): Promise<CutDecision> {
  const ctx = {
    units: input.units,
    clips: input.clips,
    assets: input.assets,
    target: input.brief.target ?? { minSeconds: 5, maxSeconds: DEFAULT_MAX_SECONDS },
    briefTexts: [input.brief.topic ?? '', input.brief.hints ?? ''],
  };
  const result = await aiObject<CutDecision>({
    lane: 'video_ai',
    system: systemPrompt(input.brief.locale),
    prompt: buildCutPrompt(input),
    toolName: 'schnitt_festlegen',
    toolDescription: 'Legt fest, welche Sätze in welcher Reihenfolge ins fertige Video kommen.',
    schema: TOOL_SCHEMA,
    reasoning: 'medium',
    temperature: 0.2,
    // Reasoning tokens count against the output budget (generate.ts).
    maxOutputTokens: 8000,
    // A job in the background: waiting beats failing. 60 s per provider keeps a
    // slow Melious from starving the Mistral fallback (08.12.2026).
    timeoutMs: 180_000,
    maxAttemptMs: 60_000,
    ...(signal !== null && { signal }),
    label: 'video_ai_cut',
    validate: (raw) => {
      const parsed = answerSchema.safeParse(raw);
      if (!parsed.success) return { ok: false, error: parsed.error.message };
      const unitIds = parsed.data.szenen.flatMap((s) => s.segmente);
      const validation = validateEdl(cutOnlyEdl(unitIds, input.brief.format), ctx);
      if (!validation.ok) return { ok: false, error: validation.errors.join('\n') };
      return {
        ok: true,
        value: {
          unitIds,
          scenes: parsed.data.szenen.map((s, i) => ({
            id: `s${i + 1}`,
            name: s.name.slice(0, SCENE_NAME_MAX).trim(),
            unitIds: s.segmente,
          })),
          omitted: Object.fromEntries(parsed.data.ausgelassen.map((o) => [o.id, o.grund])),
          rationale: parsed.data.begruendung ?? '',
          validation,
        },
      };
    },
  });

  if (!result.ok) throw result.cause ?? new Error(result.error);
  return result.data;
}
