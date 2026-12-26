/**
 * One upload is paid once, by its length, however many reels come out of it.
 * The price stays on the project that was uploaded (`themes.paidBy` of its
 * siblings points there) and goes back only when no reel of the upload is left
 * that works or is done. Until then a failed reel starts again for free.
 */
import { VIDEO_AI_ACTIVE_STATUSES } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';

export const ACTIVE_LIST = `'${VIDEO_AI_ACTIVE_STATUSES.join("', '")}'`;

const sameUpload = (a: string, b: string) => `${a}.user_id = ${b}.user_id
    AND COALESCE(${a}.themes ->> 'paidBy', ${a}.id::text)
      = COALESCE(${b}.themes ->> 'paidBy', ${b}.id::text)`;

/** Another reel of the same upload is being cut or is done; a done one counts in the trash too. */
export const otherReelStands = (row: string) => `EXISTS (
    SELECT 1 FROM video_ai_projects other
     WHERE other.id <> ${row}.id AND ${sameUpload('other', row)}
       AND (other.status = 'ready'
            OR (other.status IN (${ACTIVE_LIST}) AND other.deleted_at IS NULL)))`;

/** A trashed reel may hold the price, so the two statements below read those as well. */
const LOCK_UPLOAD_SQL = `SELECT p.id
    FROM video_ai_projects p -- upload price, trashed reels included
    JOIN video_ai_projects me ON ${sameUpload('p', 'me')}
   WHERE me.id = $1
   ORDER BY p.id
     FOR UPDATE OF p`;

const FAIL_SQL = `UPDATE video_ai_projects
    SET status = 'failed', error = $2, claim_at = NULL, updated_at = now()
  WHERE id = $1 AND status IN (${ACTIVE_LIST})
  RETURNING id`;

const CANCEL_SQL = `WITH before AS (
    SELECT id, status FROM video_ai_projects
     WHERE id = $1 AND user_id = $2 AND status IN (${ACTIVE_LIST}) AND deleted_at IS NULL
       AND current_version IS NULL
  )
  UPDATE video_ai_projects p SET status = 'cancelled', updated_at = now()
    FROM before
   WHERE p.id = before.id
  RETURNING before.status`;

const TAKE_PRICE_SQL = `WITH before AS (
    SELECT p.id, p.tree_units, p.tree_day
      FROM video_ai_projects p -- upload price, trashed reels included
      JOIN video_ai_projects me ON ${sameUpload('p', 'me')}
     WHERE me.id = $1 AND p.tree_units > 0 AND p.tree_day IS NOT NULL
       AND NOT ${otherReelStands('me')}
  )
  UPDATE video_ai_projects p SET tree_units = 0
    FROM before
   WHERE p.id = before.id
  RETURNING before.tree_units AS units, before.tree_day AS day`;

export interface TreeRefund {
  units: number;
  day: string;
}

/**
 * Marks a reel as failed and takes the price off the upload if nothing of it is
 * left. Null when the reel is no longer active. The lock makes reels that fail
 * at the same moment see each other, so the price goes back exactly once.
 */
export async function failReel(id: string, message: string): Promise<TreeRefund[] | null> {
  const postgres = getPostgresInstance();
  return postgres.transaction(async (client) => {
    await postgres.transactionQuery(client, LOCK_UPLOAD_SQL, [id]);
    const failed = await postgres.transactionQueryOne(client, FAIL_SQL, [id, message]);
    if (!failed) return null;
    return (await postgres.transactionQuery(client, TAKE_PRICE_SQL, [
      id,
    ])) as unknown as TreeRefund[];
  });
}

/**
 * Marks a reel as cancelled. Only one that had not started can give the price
 * back, and only when nothing else of the upload is left; the price may sit on
 * another reel. Null when there is nothing to cancel.
 */
export async function cancelReel(id: string, userId: string): Promise<TreeRefund[] | null> {
  const postgres = getPostgresInstance();
  return postgres.transaction(async (client) => {
    await postgres.transactionQuery(client, LOCK_UPLOAD_SQL, [id]);
    const cancelled = await postgres.transactionQueryOne(client, CANCEL_SQL, [id, userId]);
    if (!cancelled) return null;
    if (cancelled.status !== 'queued') return [];
    return (await postgres.transactionQuery(client, TAKE_PRICE_SQL, [
      id,
    ])) as unknown as TreeRefund[];
  });
}

/** Whether a failed or cancelled reel starts again on a price that was not given back. */
export async function isRetryPaid(id: string): Promise<boolean> {
  const rows = await getPostgresInstance().query<{ paid: boolean }>(
    `SELECT ${otherReelStands('p')}
            OR (p.status = 'failed' AND p.tree_units > 0)
            OR EXISTS (SELECT 1 FROM video_ai_projects payer
                        WHERE payer.id <> p.id AND ${sameUpload('payer', 'p')}
                          AND payer.tree_units > 0) AS paid
       FROM video_ai_projects p
      WHERE p.id = $1 AND p.deleted_at IS NULL`,
    [id]
  );
  return rows[0]?.paid ?? false;
}
