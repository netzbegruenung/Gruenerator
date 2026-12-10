/**
 * Which system_media rows a speech points to, and which of a set of media ids
 * are still referenced. Import, speech delete and convention delete share this,
 * so a new media column (like the poster and preview variants) is added once.
 */
import { inArray, or } from 'drizzle-orm';

import {
  conventions,
  conventionSpeeches,
  type ConventionSpeechRow,
} from '../../database/schema/parteitage.js';
import { type DrizzleDB } from '../../database/services/DrizzleService.js';

type Tx = Parameters<Parameters<DrizzleDB['transaction']>[0]>[0];

type SpeechMedia = Pick<
  ConventionSpeechRow,
  'reel_media_id' | 'poster_media_id' | 'poster_small_media_id' | 'preview_media_id'
>;

export function speechMediaIds(s: SpeechMedia): string[] {
  return [s.reel_media_id, s.poster_media_id, s.poster_small_media_id, s.preview_media_id].filter(
    (id): id is string => id !== null
  );
}

/** The subset of `ids` that a speech or a convention report still references. */
export async function usedMediaIds(db: DrizzleDB | Tx, ids: string[]): Promise<Set<string>> {
  const used = new Set<string>();
  if (ids.length === 0) return used;
  const rows = await db
    .select({
      reel_media_id: conventionSpeeches.reel_media_id,
      poster_media_id: conventionSpeeches.poster_media_id,
      poster_small_media_id: conventionSpeeches.poster_small_media_id,
      preview_media_id: conventionSpeeches.preview_media_id,
    })
    .from(conventionSpeeches)
    .where(
      or(
        inArray(conventionSpeeches.reel_media_id, ids),
        inArray(conventionSpeeches.poster_media_id, ids),
        inArray(conventionSpeeches.poster_small_media_id, ids),
        inArray(conventionSpeeches.preview_media_id, ids)
      )
    );
  for (const r of rows) for (const id of speechMediaIds(r)) used.add(id);
  const reports = await db
    .select({ id: conventions.report_media_id })
    .from(conventions)
    .where(inArray(conventions.report_media_id, ids));
  for (const r of reports) if (r.id) used.add(r.id);
  return used;
}
