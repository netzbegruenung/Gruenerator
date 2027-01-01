/**
 * Who counts as known to whom on a product without public content
 * (`CURRENT_PRODUCT.publicContent === false`): unrelated organisations share the
 * instance, so another account is only visible through an active project both
 * belong to or a document both have access to. Callers apply this only behind
 * that flag.
 */
import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';

/** Contains "Berechtigung" so `groupErrorResponse` answers a thrown one with 403. */
export const PUBLIC_CONTENT_DISABLED =
  'Keine Berechtigung: Öffentliche Inhalte gibt es hier nicht. Teile über ein Projekt oder per Link.';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * SQL predicate: the person `candidate` (a uuid expression) is visible to
 * `viewer` (a bind parameter such as `$1`).
 */
export function visiblePersonSql(viewer: string, candidate: string): string {
  return `(${candidate} = ${viewer}::uuid
    OR EXISTS (
      SELECT 1 FROM group_memberships mine
        JOIN group_memberships theirs
          ON theirs.group_id = mine.group_id AND theirs.is_active = TRUE
        JOIN groups vg
          ON vg.id = mine.group_id AND vg.deleted_at IS NULL AND vg.is_active = TRUE
         AND vg.is_system IS NOT TRUE
       WHERE mine.user_id = ${viewer}::uuid AND mine.is_active = TRUE
         AND theirs.user_id = ${candidate}
    )
    OR EXISTS (
      SELECT 1 FROM collaborative_documents vd
       WHERE vd.deleted_at IS NULL
         AND (vd.created_by = ${viewer}::uuid OR vd.permissions ? ${viewer}::text)
         AND (vd.created_by = ${candidate} OR vd.permissions ? (${candidate})::text)
    ))`;
}

export async function visiblePersonIds(
  viewerId: string,
  candidateIds: readonly string[]
): Promise<Set<string>> {
  const candidates = [...new Set(candidateIds)].filter((id) => UUID_RE.test(id));
  if (candidates.length === 0) return new Set();
  const rows = (await getPostgresInstance().query(
    `SELECT c.id::text AS id FROM unnest($2::uuid[]) AS c(id)
      WHERE ${visiblePersonSql('$1', 'c.id')}`,
    [viewerId, candidates]
  )) as Array<{ id: string }>;
  return new Set(rows.map((r) => r.id));
}
