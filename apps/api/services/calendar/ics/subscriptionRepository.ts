/** SQL of the subscribed calendars. The content is only ever stored encrypted. */
import { CALENDAR_MAX_SUBSCRIPTIONS, type CalendarSubscription } from '@gruenerator/contracts';

import { type CalendarSubscriptionRow } from '../../../database/schema/index.js';
import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { redisClient } from '../../../utils/redis/index.js';
import { encryptCredential } from '../../../utils/validation/encryption.js';
import { isRowId } from '../../trash/ownedRowTrash.js';

export type StoredSubscription = Pick<
  CalendarSubscriptionRow,
  'id' | 'name' | 'kind' | 'content_encrypted'
>;

export const cacheKey = (id: string) => `calendar:ics:${id}`;

export async function listSubscriptions(userId: string): Promise<StoredSubscription[]> {
  const rows = await getPostgresInstance().query(
    `SELECT id, name, kind, content_encrypted
       FROM calendar_subscriptions
      WHERE user_id = $1
      ORDER BY created_at, id`,
    [userId]
  );
  return rows as unknown as StoredSubscription[];
}

/** Null when the person already has the most calendars there can be. */
export async function insertSubscription(
  userId: string,
  { name, kind, content }: { name: string; kind: CalendarSubscription['kind']; content: string }
): Promise<string | null> {
  return getPostgresInstance().transaction(async (tx) => {
    // Two calendars added at once are counted one after the other.
    await tx.query('SELECT 1 FROM profiles WHERE id = $1 FOR UPDATE', [userId]);
    const { rows } = await tx.query<{ id: string }>(
      `INSERT INTO calendar_subscriptions (user_id, name, kind, content_encrypted)
       SELECT $1::uuid, $2, $3, $4
        WHERE (SELECT count(*) FROM calendar_subscriptions WHERE user_id = $1::uuid) < $5
       RETURNING id`,
      [userId, name, kind, encryptCredential(content), CALENDAR_MAX_SUBSCRIPTIONS]
    );
    return rows[0]?.id ?? null;
  });
}

export async function renameSubscription(
  userId: string,
  id: string,
  name: string
): Promise<boolean> {
  if (!isRowId(id)) return false;
  const rows = await getPostgresInstance().query(
    `UPDATE calendar_subscriptions SET name = $3, updated_at = now()
      WHERE id = $1 AND user_id = $2 RETURNING id`,
    [id, userId, name]
  );
  return rows.length > 0;
}

export async function removeSubscription(userId: string, id: string): Promise<boolean> {
  if (!isRowId(id)) return false;
  const rows = await getPostgresInstance().query(
    'DELETE FROM calendar_subscriptions WHERE id = $1 AND user_id = $2 RETURNING id',
    [id, userId]
  );
  if (rows.length === 0) return false;
  // It would expire by itself within 15 minutes.
  await redisClient.del(cacheKey(id)).catch(() => undefined);
  return true;
}
