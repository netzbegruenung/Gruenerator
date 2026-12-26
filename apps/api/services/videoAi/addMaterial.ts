/**
 * "Videos, Bilder oder Musik" in a finished cut: the worker looks at the new
 * files and the project is `ready` again with the same versions. Nothing of it
 * changes the cut; the person puts the files in by hand. Only the new footage
 * is paid.
 */
import {
  VIDEO_AI_ACTIVE_STATUSES,
  videoAiTreeUnits,
  type VideoAiInput,
} from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { getTreeBudget } from '../trees/index.js';

import { reserveVideoAiTrees } from './defaults.js';
import { checkAddedMaterial } from './material.js';
import { loadOwnMedia, loadOwnProjectRow, probeMissingDurations } from './projectRepository.js';
import { type StoredVideoAiInput } from './projectTypes.js';

export type AddMaterialResult =
  { ok: true } | { ok: false; status: 400 | 404 | 409 | 429 | 503; error: string };

const BUSY = 'Gerade läuft schon ein KI-Schnitt. Warte, bis er fertig ist.';

/** `inputs = $5` keeps two tabs from dropping each other's files. */
const QUEUE_SQL = `UPDATE video_ai_projects
    SET status = 'queued', attempts = 0, error = NULL, claim_at = NULL,
        inputs = $3::jsonb, tree_units = $4, tree_day = $6, updated_at = now()
  WHERE id = $1 AND user_id = $2 AND status = 'ready' AND current_version IS NOT NULL
    AND inputs = $5::jsonb AND deleted_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM video_ai_projects other
                     WHERE other.user_id = $2 AND other.status = ANY($7::text[])
                       AND other.deleted_at IS NULL)
  RETURNING id`;

export async function addMaterial(
  userId: string,
  projectId: string,
  added: readonly VideoAiInput[]
): Promise<AddMaterialResult> {
  const row = await loadOwnProjectRow(projectId, userId);
  if (!row) return { ok: false, status: 404, error: 'KI-Schnitt nicht gefunden.' };
  if (row.status !== 'ready' || row.current_version === null) {
    return {
      ok: false,
      status: 409,
      error: 'Dateien lassen sich erst nach dem Schnitt dazugeben.',
    };
  }
  const media = await loadOwnMedia(
    userId,
    added.map((i) => i.mediaId)
  );
  // A clip from a long video shows minutes of it; its full length is not this reel's.
  const used =
    row.parent_project_id === null
      ? (row.analysis?.clips ?? []).reduce((sum, c) => sum + c.duration, 0)
      : 0;
  const material = checkAddedMaterial(
    added,
    media,
    await probeMissingDurations(media),
    row.inputs,
    used
  );
  if (!material.ok) return { ok: false, status: 400, error: material.error };

  const units = material.clipSeconds > 0 ? videoAiTreeUnits(material.clipSeconds) : 0;
  let day: string | null = null;
  if (units > 0) {
    const reservation = await reserveVideoAiTrees(userId, units);
    if (!reservation.ok) return reservation;
    day = reservation.day;
  }
  const inputs: StoredVideoAiInput[] = [...row.inputs, ...material.inputs];
  let queued = false;
  try {
    const rows = await getPostgresInstance().query<{ id: string }>(QUEUE_SQL, [
      row.id,
      userId,
      JSON.stringify(inputs),
      units,
      JSON.stringify(row.inputs),
      day,
      [...VIDEO_AI_ACTIVE_STATUSES],
    ]);
    queued = rows.length > 0;
  } finally {
    if (!queued && day) await getTreeBudget().release(userId, units, day);
  }
  return queued ? { ok: true } : { ok: false, status: 409, error: BUSY };
}
