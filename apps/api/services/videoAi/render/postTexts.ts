/**
 * Post texts for a finished KI-Schnitt render: one model call, one text per
 * platform. What is binding is enforced afterwards, in code: hashtags only
 * from words the person said, a cap on their number, and the length limit,
 * cut at a sentence end. A model failure is no failure of the render: every
 * platform then gets the hook title.
 */
import { videoAiPostPlatformSchema, type VideoAiPostPlatform } from '@gruenerator/contracts';
import { z } from 'zod';

import { createLogger } from '../../../utils/logger.js';
import { aiObject } from '../../ai/generate.js';
import { type CutBrief } from '../decideCut.js';
import { videoAiPrompt } from '../prompts.js';

const log = createLogger('videoAiPostTexts');

type Texts = Record<VideoAiPostPlatform, string>;

/** `hashtags` 0 = none at all (the Shorts title carries no tags). */
export const POST_LIMITS: Record<VideoAiPostPlatform, { chars: number; hashtags: number }> = {
  instagram: { chars: 2200, hashtags: 5 },
  tiktok: { chars: 2200, hashtags: 5 },
  youtube_shorts: { chars: 100, hashtags: 0 },
  linkedin: { chars: 3000, hashtags: 3 },
  bluesky: { chars: 300, hashtags: 2 },
  mastodon: { chars: 500, hashtags: 3 },
};

const PLATFORMS = videoAiPostPlatformSchema.options;

/** Case-insensitive, umlaut spellings equal (ä = ae …), punctuation gone. */
export function normalizeTag(token: string): string {
  return token
    .normalize('NFC')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

const HASHTAG = /#[\p{L}\p{N}_]+/gu;

function limitHashtags(text: string, spoken: ReadonlySet<string>, max: number): string {
  let kept = 0;
  const out = text.replace(HASHTAG, (tag) => {
    const ok = spoken.has(normalizeTag(tag.slice(1))) && kept < max;
    if (ok) kept += 1;
    return ok ? tag : '';
  });
  return out
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trimEnd())
    .join('\n')
    .replace(/\s+([.,!?;:])/g, '$1')
    .trim();
}

function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  let end = -1;
  for (const m of head.matchAll(/[.!?](?=\s|$)/g)) end = m.index;
  // A sentence end only counts if it keeps at least half the room.
  if (end + 1 >= max / 2) return head.slice(0, end + 1);
  const space = head.slice(0, max - 1).search(/\s\S*$/);
  return `${(space > 0 ? head.slice(0, space) : head.slice(0, max - 1)).trimEnd()}…`;
}

/** An empty result (only unsaid hashtags) becomes the hook title, cut to the limit. */
export function enforcePostLimits(
  texts: Texts,
  transcriptWords: readonly string[],
  hookTitle = ''
): Texts {
  const spoken = new Set(transcriptWords.map(normalizeTag).filter((w) => w !== ''));
  const out = {} as Texts;
  for (const platform of PLATFORMS) {
    const limit = POST_LIMITS[platform];
    const text = shorten(
      limitHashtags(texts[platform].normalize('NFC'), spoken, limit.hashtags),
      limit.chars
    );
    out[platform] = text === '' ? shorten(hookTitle.normalize('NFC'), limit.chars) : text;
  }
  return out;
}

const answerSchema = z.object({
  instagram: z.string().min(1),
  tiktok: z.string().min(1),
  youtube_shorts: z.string().min(1),
  linkedin: z.string().min(1),
  bluesky: z.string().min(1),
  mastodon: z.string().min(1),
});

const TOOL_SCHEMA = {
  type: 'object',
  properties: Object.fromEntries(
    PLATFORMS.map((p) => [p, { type: 'string', description: `Text für ${p}` }])
  ),
  required: [...PLATFORMS],
};

function systemPrompt(locale: CutBrief['locale']): string {
  const prompt = videoAiPrompt('posttexte.md');
  if (locale !== 'de-AT') return prompt;
  return (
    `${prompt}\n## LÄNDERKONTEXT: ÖSTERREICH\n\n` +
    'Die Person spricht österreichisches Deutsch; schreibe ebenso (Jänner, heuer, Gemeinderat) ' +
    'und nenne die Partei „Die Grünen“.\n'
  );
}

export interface PostTextsInput {
  hookTitle: string;
  transcriptText: string;
  transcriptWords: string[];
  brief: CutBrief;
  locale: 'de-DE' | 'de-AT';
}

function prompt(input: PostTextsInput): string {
  return [
    `# Hook-Titel\n${input.hookTitle}`,
    input.brief.topic ? `# Thema\n${input.brief.topic}` : null,
    input.brief.hints ? `# Hinweise\n${input.brief.hints}` : null,
    `# Transkript\n${input.transcriptText}`,
  ]
    .filter((s): s is string => s !== null)
    .join('\n\n');
}

export async function generatePostTexts(input: PostTextsInput): Promise<Texts> {
  const fallback = Object.fromEntries(PLATFORMS.map((p) => [p, input.hookTitle])) as Texts;
  try {
    const result = await aiObject<Texts>({
      lane: 'video_ai_posts',
      system: systemPrompt(input.locale),
      prompt: prompt(input),
      toolName: 'posttexte_festlegen',
      toolDescription: 'Legt je Plattform den Begleittext zum Video fest.',
      schema: TOOL_SCHEMA,
      temperature: 0.4,
      maxOutputTokens: 3000,
      timeoutMs: 60_000,
      label: 'video_ai_posts',
      validate: (raw) => {
        const parsed = answerSchema.safeParse(raw);
        return parsed.success
          ? { ok: true, value: parsed.data }
          : { ok: false, error: parsed.error.message };
      },
    });
    if (!result.ok) throw result.cause ?? new Error(result.error);
    return enforcePostLimits(result.data, input.transcriptWords, input.hookTitle);
  } catch (error) {
    log.warn(
      `post texts fell back to the hook title: ${error instanceof Error ? error.message : String(error)}`
    );
    return fallback;
  }
}
