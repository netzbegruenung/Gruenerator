/**
 * One-off: find the points in `user_memories` and `chat_thread_recall` whose
 * `user_id` no longer has a profile. Account deletion did not clear these two
 * collections before the fix, so deleted people left their memories and chat
 * recall behind in Qdrant. Never runs automatically.
 *
 * Dry run (default) only reports counts per collection; `--apply` deletes:
 *
 *   pnpm --filter @gruenerator/api exec tsx scripts/sweepOrphanMemoryVectors.ts [--apply]
 */
import 'dotenv/config';

import { getPostgresInstance } from '../database/services/PostgresService.js';
import { getQdrantInstance } from '../database/services/QdrantService/index.js';
import { CHAT_THREAD_RECALL_COLLECTION } from '../services/chat/threadRecallEmbeddingService.js';
import { USER_MEMORIES_COLLECTION } from '../services/memory/index.js';

const apply = process.argv.includes('--apply');

async function pointsPerUser(collection: string): Promise<Map<string, number>> {
  const client = getQdrantInstance().readClient(collection);
  const counts = new Map<string, number>();
  let offset: string | number | null = null;
  do {
    const page = await client.scroll(collection, {
      with_payload: ['user_id'],
      with_vector: false,
      limit: 500,
      ...(offset !== null ? { offset } : {}),
    });
    for (const point of page.points) {
      const userId = point.payload?.user_id;
      const key = typeof userId === 'string' ? userId : '(no user_id)';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    offset = (page.next_page_offset as string | number | null | undefined) ?? null;
  } while (offset !== null);
  return counts;
}

async function main(): Promise<void> {
  await getQdrantInstance().init();
  const postgres = getPostgresInstance();

  for (const collection of [USER_MEMORIES_COLLECTION, CHAT_THREAD_RECALL_COLLECTION]) {
    const counts = await pointsPerUser(collection);
    const userIds = [...counts.keys()].filter((id) => id !== '(no user_id)');
    const rows = (await postgres.query(
      `SELECT id::text AS id FROM profiles WHERE id::text = ANY($1::text[])`,
      [userIds]
    )) as { id: string }[];
    const alive = new Set(rows.map((r) => r.id));
    const orphans = userIds.filter((id) => !alive.has(id));
    const orphanPoints = orphans.reduce((sum, id) => sum + (counts.get(id) ?? 0), 0);
    const total = [...counts.values()].reduce((a, b) => a + b, 0);

    console.log(
      `${collection}: ${total} points, ${orphanPoints} orphaned from ${orphans.length} deleted users` +
        (counts.has('(no user_id)')
          ? `, ${counts.get('(no user_id)')} without user_id (left alone)`
          : '')
    );

    if (!apply || orphans.length === 0) continue;
    const client = getQdrantInstance().writeClient(collection);
    for (let i = 0; i < orphans.length; i += 100) {
      await client.delete(collection, {
        wait: true,
        filter: { must: [{ key: 'user_id', match: { any: orphans.slice(i, i + 100) } }] },
      });
    }
    console.log(`${collection}: deleted ${orphanPoints} points`);
  }

  if (!apply) console.log('Dry run — nothing deleted. Pass --apply to delete.');
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
