/**
 * The id of a living project named by its Notion-style slug or its raw UUID, or
 * null. Says nothing about membership; the caller checks that.
 */
import { extractSlugSuffix } from '@gruenerator/shared/utils';

import { getPostgresInstance } from '../../database/services/PostgresService.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function resolveGroupId(slugOrId: string): Promise<string | null> {
  const postgres = getPostgresInstance();
  await postgres.ensureInitialized();

  const suffix = extractSlugSuffix(slugOrId);
  // Without a suffix the input can only be a raw UUID; reject anything else
  // before the query, where a non-UUID would crash the id cast.
  if (!suffix && !UUID_RE.test(slugOrId)) return null;

  const row = (await postgres.queryOne(
    suffix
      ? 'SELECT id FROM groups WHERE slug_suffix = $1 AND deleted_at IS NULL'
      : 'SELECT id FROM groups WHERE id = $1 AND deleted_at IS NULL',
    [suffix ?? slugOrId],
    { table: 'groups' }
  )) as { id: string } | null;
  return row?.id ?? null;
}
