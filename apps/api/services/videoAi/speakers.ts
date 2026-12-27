/**
 * Which clips show the same person. Attempts at one statement often sit in
 * separate files, and so do the greetings of five different people: the words
 * alone cannot tell the two apart (#7047). One still per clip on one sheet is
 * enough, compared by clothes, hair and surroundings; nobody is identified.
 *
 * Only a clear difference separates two clips. In doubt they stay candidates
 * for the same statement, which is how it was without this step.
 */
import { z } from 'zod';

import { aiObject } from '../ai/generate.js';
import { getSharedMediaService } from '../sharedMediaService.js';

import { composeGrid, grabFrame } from './contactSheet.js';
import { type StoredClipAnalysis } from './projectTypes.js';

const answerSchema = z.object({ personen: z.array(z.number().int().min(0)) });

function prompt(count: number): string {
  return (
    `Das Bild zeigt ${count} Standbilder aus ${count} verschiedenen Videos, in drei Spalten, ` +
    'zeilenweise von links oben nach rechts unten gelesen.\n' +
    'In welchen Videos spricht dieselbe Person? Vergleiche Kleidung, Haare und Umgebung. Gib ' +
    `genau ${count} Nummern an, eine je Standbild, in dieser Reihenfolge: gleiche Nummer = ` +
    'dieselbe Person, beginnend mit 1. Bist du nicht sicher, dass es zwei verschiedene Personen ' +
    'sind, gib ihnen dieselbe Nummer. 0, wenn mehrere Personen oder niemand zu sehen ist. ' +
    'Du sollst niemanden erkennen oder benennen.'
  );
}

/** The time of a frame with somebody in it, as close to the middle of the clip as possible. */
export function stillTime(clip: Pick<StoredClipAnalysis, 'cells' | 'duration'>): number | null {
  const middle = clip.duration / 2;
  const seen = clip.cells.filter((c) => c.position !== 'keine');
  if (seen.length === 0) return null;
  return seen.reduce((a, b) => (Math.abs(b.t - middle) < Math.abs(a.t - middle) ? b : a)).t;
}

/** Clip id → number of the person; null where nobody or more than one is seen. */
export async function findSpeakers(
  clips: readonly StoredClipAnalysis[]
): Promise<Map<string, number | null>> {
  const speakers = new Map<string, number | null>(clips.map((c) => [c.clipId, null]));
  const stills: { clipId: string; frame: Buffer }[] = [];
  for (const clip of clips) {
    const t = stillTime(clip);
    const file = getSharedMediaService().getMediaFilePath(`${clip.proxyShareToken}/media.mp4`);
    if (t !== null && file) stills.push({ clipId: clip.clipId, frame: await grabFrame(file, t) });
  }
  if (stills.length < 2) return speakers;

  const jpeg = await composeGrid(stills.map((s) => s.frame));
  const count = stills.length;
  const result = await aiObject<number[]>({
    lane: 'video_ai',
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { data: jpeg.toString('base64'), media_type: 'image/jpeg' } },
          { type: 'text', text: prompt(count) },
        ],
      },
    ],
    toolName: 'personen_zuordnen',
    toolDescription: 'Sagt, welche Standbilder dieselbe Person zeigen.',
    schema: {
      type: 'object',
      properties: {
        personen: {
          type: 'array',
          minItems: count,
          maxItems: count,
          items: { type: 'integer' },
        },
      },
      required: ['personen'],
    },
    temperature: 0.2,
    timeoutMs: 60_000,
    label: 'video_ai_speakers',
    validate: (raw) => {
      const parsed = answerSchema.safeParse(raw);
      if (!parsed.success) return { ok: false, error: parsed.error.message };
      const got = parsed.data.personen.length;
      return got === count
        ? { ok: true, value: parsed.data.personen }
        : { ok: false, error: `Genau ${count} Nummern angeben, nicht ${got}.` };
    },
  });
  if (!result.ok) throw result.cause ?? new Error(result.error);
  stills.forEach(({ clipId }, i) => speakers.set(clipId, result.data[i] || null));
  return speakers;
}
