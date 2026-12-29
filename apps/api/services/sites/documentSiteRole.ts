/**
 * The Website role a person has on a document: a doc that is a blog article can be read and
 * edited by whoever may do so on its Website. Computed on every access, never copied into the
 * doc's permissions. services/hocuspocus/src/auth.ts asks the same way.
 */
import { type SiteRole } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';

import { SITE_ROLE_SQL } from './siteRoleSql.js';

/** Null without a live article on a live Website, and for a trashed document. */
export async function siteRoleForDocument(
  documentId: string,
  userId: string
): Promise<SiteRole | null> {
  const rows = await getPostgresInstance().query<{ site_id: string }>(
    `SELECT sp.site_id FROM site_posts sp
       JOIN user_sites us ON us.id = sp.site_id AND us.deleted_at IS NULL
       JOIN collaborative_documents cd ON cd.id = sp.document_id AND cd.deleted_at IS NULL
      WHERE sp.document_id = $1 AND sp.deleted_at IS NULL`,
    [documentId]
  );
  const siteId = rows[0]?.site_id;
  if (!siteId) return null;
  const roles = await getPostgresInstance().query<{ role: SiteRole }>(SITE_ROLE_SQL, [
    siteId,
    userId,
  ]);
  return roles[0]?.role ?? null;
}
