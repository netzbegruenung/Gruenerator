/** SQL of the subscription links. The token is looked up by hash and kept encrypted. */
import { type CalendarFeedRow } from '../../../database/schema/index.js';
import { getPostgresInstance } from '../../../database/services/PostgresService.js';

/** `groupId` null is „Mein Kalender“. */
type Owner = { userId: string; groupId: string | null };

export type FeedWithAccount = Pick<CalendarFeedRow, 'user_id' | 'group_id' | 'sources'> & {
  is_admin: boolean | null;
  email: string | null;
};

export async function upsertFeed(
  { userId, groupId }: Owner,
  feed: Pick<CalendarFeedRow, 'sources' | 'token_hash' | 'token_encrypted'>
): Promise<void> {
  await getPostgresInstance().query(
    `INSERT INTO calendar_feeds (user_id, group_id, sources, token_hash, token_encrypted)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id, group_id) DO UPDATE
        SET sources = EXCLUDED.sources, token_hash = EXCLUDED.token_hash,
            token_encrypted = EXCLUDED.token_encrypted, updated_at = now()`,
    [userId, groupId, feed.sources, feed.token_hash, feed.token_encrypted]
  );
}

export async function getFeed({
  userId,
  groupId,
}: Owner): Promise<Pick<CalendarFeedRow, 'sources' | 'token_encrypted'> | null> {
  const rows = await getPostgresInstance().query(
    `SELECT sources, token_encrypted FROM calendar_feeds
      WHERE user_id = $1 AND group_id IS NOT DISTINCT FROM $2`,
    [userId, groupId]
  );
  return (rows[0] as Pick<CalendarFeedRow, 'sources' | 'token_encrypted'> | undefined) ?? null;
}

export async function deleteFeed({ userId, groupId }: Owner): Promise<void> {
  await getPostgresInstance().query(
    'DELETE FROM calendar_feeds WHERE user_id = $1 AND group_id IS NOT DISTINCT FROM $2',
    [userId, groupId]
  );
}

export async function findFeedByHash(tokenHash: string): Promise<FeedWithAccount | null> {
  const rows = await getPostgresInstance().query(
    `SELECT f.user_id, f.group_id, f.sources, p.is_admin, p.email
       FROM calendar_feeds f
       JOIN profiles p ON p.id = f.user_id
      WHERE f.token_hash = $1`,
    [tokenHash]
  );
  return (rows[0] as FeedWithAccount | undefined) ?? null;
}

/** For the name of a subscribed project calendar. */
export async function getProjectName(groupId: string): Promise<string | null> {
  const rows = await getPostgresInstance().query(
    'SELECT name FROM groups WHERE id = $1 AND deleted_at IS NULL',
    [groupId]
  );
  return (rows[0] as { name: string } | undefined)?.name ?? null;
}
