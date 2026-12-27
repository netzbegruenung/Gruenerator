/**
 * The step before the cut: is this one topic, or did the person upload two
 * different ones? A wrong split costs a question, a missed one puts a Christmas
 * greeting into a statement about a bill, so the prompt asks for topics nobody
 * would put into the same reel, and what is left over belongs to no topic.
 */
import { z } from 'zod';

import { aiObject } from '../../ai/generate.js';
import { type BriefClip } from '../footageBrief.js';
import { isClickbait } from '../hookTitles.js';
import { type StoredVideoAiTheme } from '../projectTypes.js';
import { videoAiPrompt } from '../prompts.js';
import { type TakeGroup } from '../takeGroups.js';
import { type TranscriptUnit } from '../transcriptUnits.js';

/** Below this nobody would cut a reel from it. */
export const MIN_THEME_WORDS = 8;
const MAX_THEMES = 8;
const TITLE_MAX = 60;

export interface ThemesInput {
  topic: string | null;
  clips: readonly (BriefClip & { title: string; summary: string })[];
  /** Footage sentences in recording order. */
  units: readonly TranscriptUnit[];
  takes: readonly TakeGroup[];
}

const answerSchema = z.object({
  themen: z
    .array(
      z.object({
        titel: z.string().trim().min(1),
        kernsatz: z.string(),
        abschnitte: z.array(z.object({ von: z.string(), bis: z.string() })).min(1),
        broll: z
          .array(z.string())
          .nullish()
          .transform((v) => v ?? []),
        passt_zum_briefing: z.boolean().nullish(),
      })
    )
    .min(1)
    .max(MAX_THEMES),
});
export type ThemesAnswer = z.infer<typeof answerSchema>;

const TOOL_SCHEMA = {
  type: 'object',
  properties: {
    themen: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          titel: { type: 'string', description: 'Zwei bis fünf Wörter' },
          kernsatz: { type: 'string', description: 'Satz-ID der stärksten Aussage' },
          abschnitte: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                von: { type: 'string', description: 'erste Satz-ID' },
                bis: { type: 'string', description: 'letzte Satz-ID im selben Clip' },
              },
              required: ['von', 'bis'],
            },
          },
          broll: { type: 'array', items: { type: 'string' }, description: 'Clip-IDs' },
          passt_zum_briefing: { type: 'boolean' },
        },
        required: ['titel', 'kernsatz', 'abschnitte'],
      },
    },
  },
  required: ['themen'],
};

export function buildThemesPrompt(input: ThemesInput): string {
  const lines = [`# Briefing\nThema: ${input.topic ?? 'nicht angegeben'}`, '', '# Rohmaterial'];
  for (const clip of input.clips) {
    lines.push(`## Clip ${clip.id} „${clip.title}“${clip.role === 'broll' ? ' (B-Roll)' : ''}`);
    if (clip.summary) lines.push(`Zu sehen: ${clip.summary}`);
    for (const u of input.units) if (u.clipId === clip.id) lines.push(`${u.id} „${u.text}“`);
  }
  return lines.join('\n');
}

/** The answer as topics with their sentences, or what is wrong with it. */
export function resolveThemes(
  answer: ThemesAnswer,
  input: ThemesInput
): { ok: true; themes: StoredVideoAiTheme[] } | { ok: false; error: string } {
  const position = new Map(input.units.map((u, i) => [u.id, i]));
  const broll = new Set(input.clips.filter((c) => c.role === 'broll').map((c) => c.id));
  const repeated = new Set(
    input.takes.flatMap((t) => t.unitIds.filter((id) => id !== t.preferred))
  );
  const owner = new Map<string, string>();
  const errors: string[] = [];
  const themes: StoredVideoAiTheme[] = [];
  for (const t of answer.themen) {
    const own = new Set<string>();
    for (const { von, bis } of t.abschnitte) {
      const from = position.get(von);
      const to = position.get(bis);
      if (from === undefined || to === undefined) {
        errors.push(`„${t.titel}“: ${from === undefined ? von : bis} gibt es nicht.`);
      } else if (to < from || input.units[from].clipId !== input.units[to].clipId) {
        errors.push(`„${t.titel}“: ${von} bis ${bis} ist kein Abschnitt in einem Clip.`);
      } else {
        for (const u of input.units.slice(from, to + 1)) {
          const other = owner.get(u.id);
          if (other !== undefined && other !== t.titel) {
            errors.push(`${u.id} steht in zwei Themen („${other}“ und „${t.titel}“).`);
          }
          owner.set(u.id, t.titel);
          own.add(u.id);
        }
      }
    }
    if (isClickbait(t.titel)) errors.push(`„${t.titel}“ klingt reißerisch.`);
    const units = input.units.filter((u) => own.has(u.id));
    if (units.reduce((n, u) => n + u.words.length, 0) < MIN_THEME_WORDS) continue;
    const quote = units.find((u) => u.id === t.kernsatz) ?? units[0];
    themes.push({
      id: `t${themes.length + 1}`,
      title: t.titel.slice(0, TITLE_MAX),
      quote: quote.text,
      seconds: units
        .filter((u) => !repeated.has(u.id))
        .reduce((sum, u) => sum + (u.end - u.start), 0),
      clipIds: [
        ...new Set([...units.map((u) => u.clipId), ...t.broll.filter((c) => broll.has(c))]),
      ],
      matchesBrief: input.topic !== null && t.passt_zum_briefing === true,
      unitIds: units.map((u) => u.id),
    });
  }
  return errors.length > 0 ? { ok: false, error: errors.join('\n') } : { ok: true, themes };
}

export async function findThemes(input: ThemesInput): Promise<StoredVideoAiTheme[]> {
  const result = await aiObject<StoredVideoAiTheme[]>({
    lane: 'video_ai',
    system: videoAiPrompt('themen.md'),
    prompt: buildThemesPrompt(input),
    toolName: 'themen_nennen',
    toolDescription: 'Nennt die Themen des Rohmaterials und welche Sätze dazugehören.',
    schema: TOOL_SCHEMA,
    reasoning: 'medium',
    temperature: 0.2,
    maxOutputTokens: 6000,
    timeoutMs: 180_000,
    maxAttemptMs: 60_000,
    label: 'video_ai_themes',
    validate: (raw) => {
      const parsed = answerSchema.safeParse(raw);
      if (!parsed.success) return { ok: false, error: parsed.error.message };
      const resolved = resolveThemes(parsed.data, input);
      return resolved.ok
        ? { ok: true, value: resolved.themes }
        : { ok: false, error: resolved.error };
    },
  });
  if (!result.ok) throw result.cause ?? new Error(result.error);
  return result.data;
}
