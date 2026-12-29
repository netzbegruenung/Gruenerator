/**
 * Papierkorb of blog articles. An article belongs to its Website, not to a person: admins of the
 * live Website see, restore and purge it (`siteAdminExpr`, the rule of the site's own trash).
 * A restored article comes back as a draft, so nothing goes online again unasked.
 */
import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import {
  isRowId,
  isUniqueViolation,
  type OwnedRestoreResult,
  type Trashed,
} from '../../trash/ownedRowTrash.js';
import { type TrashCursor, trashKeysetWhere, trashOrderBy } from '../../trash/trashCursor.js';
import { siteAdminExpr } from '../userSiteTrash.js';

import { trashSitePost } from './postService.js';

type TrashedPostRow = Trashed<{ title: string }>;

/** The document's title, for an article that has one; its own column otherwise. */
const TITLE = `CASE WHEN p.document_id IS NULL THEN p.title
  ELSE COALESCE(NULLIF(cd.title, ''), 'Ohne Titel') END AS title`;
const DOC_JOIN = `LEFT JOIN collaborative_documents cd
         ON cd.id = p.document_id AND cd.deleted_at IS NULL`;

export function listTrashedSitePosts(
  userId: string,
  opts: { limit: number; before: TrashCursor | null }
): Promise<TrashedPostRow[]> {
  const params: unknown[] = [userId];
  const keyset = trashKeysetWhere('p.deleted_at', 'p.id', opts.before, params);
  params.push(opts.limit);
  return getPostgresInstance().query<TrashedPostRow>(
    `SELECT p.id, ${TITLE}, p.deleted_at FROM site_posts p
       JOIN user_sites us ON us.id = p.site_id AND us.deleted_at IS NULL
       ${DOC_JOIN}
      WHERE p.deleted_at IS NOT NULL AND ${siteAdminExpr('us', '$1')} AND ${keyset}
      ORDER BY ${trashOrderBy('p.deleted_at', 'p.id')}
      LIMIT $${params.length}`,
    params
  );
}

export async function getTrashedSitePost(
  userId: string,
  id: string
): Promise<TrashedPostRow | 'not_found' | 'forbidden'> {
  if (!isRowId(id)) return 'not_found';
  const rows = await getPostgresInstance().query<TrashedPostRow & { is_admin: boolean }>(
    `SELECT p.id, ${TITLE}, p.deleted_at, ${siteAdminExpr('us', '$2')} AS is_admin
       FROM site_posts p
       JOIN user_sites us ON us.id = p.site_id AND us.deleted_at IS NULL
       ${DOC_JOIN}
      WHERE p.id = $1 AND p.deleted_at IS NOT NULL`,
    [id, userId]
  );
  if (!rows[0]) return 'not_found';
  const { is_admin, ...row } = rows[0];
  return is_admin ? row : 'forbidden';
}

export type SitePostRestoreResult =
  | OwnedRestoreResult
  /** Its document is in the Papierkorb and has to come back first. */
  | 'document_trashed'
  /** Its document backs another article by now. */
  | 'document_taken';

/** Back as a draft; an address another article took meanwhile answers `conflict`. */
export async function restoreSitePost(userId: string, id: string): Promise<SitePostRestoreResult> {
  const found = await getTrashedSitePost(userId, id);
  if (typeof found === 'string') return found;
  try {
    return await getPostgresInstance().transaction(
      async (client): Promise<SitePostRestoreResult> => {
        const { rows } = await client.query<{ document_id: string | null }>(
          'SELECT document_id FROM site_posts WHERE id = $1 AND deleted_at IS NOT NULL',
          [id]
        );
        if (!rows[0]) return 'not_found';
        const documentId = rows[0].document_id;
        if (documentId) {
          // Lock order: document, then article, as `connectDocument`.
          const { rows: documents } = await client.query<{ trashed: boolean }>(
            `SELECT deleted_at IS NOT NULL AS trashed FROM collaborative_documents
              WHERE id = $1 FOR UPDATE`,
            [documentId]
          );
          if (!documents[0]) return 'not_found';
          if (documents[0].trashed) return 'document_trashed';
          const { rowCount } = await client.query(
            'SELECT 1 FROM site_posts WHERE document_id = $1 AND id <> $2 AND deleted_at IS NULL',
            [documentId, id]
          );
          if (rowCount) return 'document_taken';
        }
        const { rowCount } = await client.query(
          `UPDATE site_posts SET deleted_at = NULL, status = 'draft', published = NULL,
             rev = rev + 1, updated_at = now()
           WHERE id = $1 AND deleted_at IS NOT NULL`,
          [id]
        );
        return rowCount ? 'ok' : 'not_found';
      }
    );
  } catch (error) {
    if (isUniqueViolation(error)) return 'conflict';
    throw error;
  }
}

export async function purgeSitePost(id: string, cutoff: Date | null): Promise<boolean> {
  if (!isRowId(id)) return false;
  const rows = await getPostgresInstance().query<{ id: string }>(
    `DELETE FROM site_posts
      WHERE id = $1 AND deleted_at IS NOT NULL AND ($2::timestamptz IS NULL OR deleted_at < $2)
      RETURNING id`,
    [id, cutoff]
  );
  return rows.length > 0;
}

export async function listExpiredSitePosts(
  cutoff: Date,
  limit: number
): Promise<Array<{ id: string; userId: string | null }>> {
  const rows = await getPostgresInstance().query<{ id: string; created_by: string | null }>(
    `SELECT id, created_by FROM site_posts
      WHERE deleted_at IS NOT NULL AND deleted_at < $1
      ORDER BY deleted_at LIMIT $2`,
    [cutoff, limit]
  );
  return rows.map((row) => ({ id: row.id, userId: row.created_by }));
}

/** The Papierkorb's own delete path (by id alone), with the rights of `trashSitePost`. */
export async function trashSitePostById(
  userId: string,
  id: string
): Promise<'ok' | 'not_found' | 'forbidden'> {
  if (!isRowId(id)) return 'not_found';
  const row = await getPostgresInstance().queryOne<{ site_id: string }>(
    'SELECT site_id FROM site_posts WHERE id = $1 AND deleted_at IS NULL',
    [id]
  );
  if (!row) return 'not_found';
  const result = await trashSitePost(userId, row.site_id, id);
  if (result.ok) return 'ok';
  return result.reason === 'forbidden' ? 'forbidden' : 'not_found';
}
