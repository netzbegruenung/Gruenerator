/**
 * "Verwerfen" on a highlight card, and its undo: flips `dismissed` on one
 * proposal. Under the same parent row lock as the cut, so a dismiss and a cut
 * on the same project cannot overwrite each other's `highlights`.
 */
import { videoAiHighlightSchema } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';

const LOCK_PARENT_SQL = `SELECT highlights FROM video_ai_projects
   WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
     FOR UPDATE`;

const SET_HIGHLIGHTS_SQL = `UPDATE video_ai_projects
    SET highlights = $2::jsonb, updated_at = now()
  WHERE id = $1`;

export async function dismissHighlight(
  userId: string,
  parentId: string,
  highlightId: string,
  dismissed: boolean
): Promise<boolean> {
  const postgres = getPostgresInstance();
  return postgres.transaction(async (client) => {
    const row = (await postgres.transactionQueryOne(client, LOCK_PARENT_SQL, [
      parentId,
      userId,
    ])) as { highlights: unknown } | null;
    if (!row) return false;
    const parsed = videoAiHighlightSchema.array().safeParse(row.highlights);
    if (!parsed.success || !parsed.data.some((h) => h.id === highlightId)) return false;
    const updated = parsed.data.map((h) => (h.id === highlightId ? { ...h, dismissed } : h));
    await postgres.transactionQuery(client, SET_HIGHLIGHTS_SQL, [
      parentId,
      JSON.stringify(updated),
    ]);
    return true;
  });
}
