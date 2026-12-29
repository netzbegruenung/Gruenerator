/**
 * The document behind an article: creating one, connecting an existing one, and finding the
 * article of a document. A connected document opens to everyone who may write on the Website
 * (`documentSiteRole.ts` trusts `site_posts.document_id`), so `connectDocument` is the guard.
 */
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

import {
  type CollabSubtype,
  type OwnedArticle,
  type SitePostOfDocument,
  type SitePostStatus,
} from '@gruenerator/contracts';
import { blockNoteToHtml, docTextHash } from '@gruenerator/hocuspocus';
import { DOCUMENT_FRAGMENT_NAME, injectHtmlIntoFragment } from '@gruenerator/shared/yjs';
import * as Y from 'yjs';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { type CollabDocRow, isDocumentOwner } from '../../docs/CollaborativeDocumentService.js';
import { checkDocumentAccess, type DocumentAccessSubject } from '../../docs/documentAccess.js';
import { isRowId } from '../../trash/ownedRowTrash.js';
import { requireSiteRole } from '../siteAccess.js';

import type { PoolClient } from 'pg';

const gzipAsync = promisify(gzip);

/** The kinds that hold prose; tables, boards, slides and canvas cannot be an article. */
const ARTICLE_SUBTYPES: readonly CollabSubtype[] = [
  'blank',
  'docs',
  'antrag',
  'pressemitteilung',
  'protokoll',
  'notizen',
  'redaktionsplan',
  'checkliste',
  'einladung',
];

/**
 * A new private document of `userId` with `html` as its Yjs start state, on the caller's
 * transaction. `html` and `hash` are what the collab service will read back.
 */
export async function insertSeededDocument(
  client: PoolClient,
  { userId, title, html }: { userId: string; title: string; html: string }
): Promise<{ id: string; html: string; hash: string }> {
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment(DOCUMENT_FRAGMENT_NAME);
  injectHtmlIntoFragment(fragment, html);
  const stored = blockNoteToHtml(fragment);
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO collaborative_documents
       (title, created_by, last_edited_by, document_subtype, permissions, is_public, content)
     VALUES ($1, $2, $2, 'blank', $3, false, $4)
     RETURNING id`,
    [
      title,
      userId,
      JSON.stringify({ [userId]: { level: 'owner', granted_at: new Date().toISOString() } }),
      stored.slice(0, 2000) || null,
    ]
  );
  const id = rows[0]!.id;
  if (fragment.length > 0) {
    await client.query(
      'INSERT INTO collaborative_documents_init (document_id, init_data) VALUES ($1, $2)',
      [id, await gzipAsync(Y.encodeStateAsUpdate(doc))]
    );
  }
  return { id, html: stored, hash: docTextHash(stored) };
}

/**
 * Whether `userId` may make this document an article. Locks the document row for the caller's
 * transaction (lock order: document, then article), so two connections cannot both pass.
 */
export async function connectDocument(
  client: PoolClient,
  { userId, documentId }: { userId: string; documentId: string }
): Promise<'ok' | 'not_owner' | 'not_found' | 'taken'> {
  const { rows } = await client.query<DocumentAccessSubject>(
    `SELECT id, created_by, permissions, is_public, share_mode FROM collaborative_documents
      WHERE id = $1 AND deleted_at IS NULL AND is_deleted = false
        AND document_subtype = ANY($2::text[])
      FOR UPDATE`,
    [documentId, ARTICLE_SUBTYPES]
  );
  if (!rows[0]) return 'not_found';
  if (!isDocumentOwner(rows[0], userId)) {
    // Someone who cannot read it must not learn that it exists.
    const { hasAccess } = await checkDocumentAccess(rows[0], userId);
    return hasAccess ? 'not_owner' : 'not_found';
  }
  const { rowCount } = await client.query(
    'SELECT 1 FROM site_posts WHERE document_id = $1 AND deleted_at IS NULL',
    [documentId]
  );
  return rowCount ? 'taken' : 'ok';
}

/**
 * The live article of a live document, whoever asks. Also on a trashed Website: the document's
 * owner has to find it there to delete it.
 */
async function liveArticleOf(documentId: string) {
  if (!isRowId(documentId)) return null;
  const rows = await getPostgresInstance().query<
    {
      post_id: string;
      site_id: string;
      status: SitePostStatus;
      site_title: string | null;
      subdomain: string;
      site_published: boolean | null;
      site_trashed: boolean;
    } & Pick<CollabDocRow, 'created_by' | 'permissions'>
  >(
    `SELECT p.id AS post_id, p.site_id, p.status, us.site_title, us.subdomain,
            us.is_published AS site_published, us.deleted_at IS NOT NULL AS site_trashed,
            cd.created_by, cd.permissions
       FROM site_posts p
       JOIN user_sites us ON us.id = p.site_id
       JOIN collaborative_documents cd ON cd.id = p.document_id AND cd.deleted_at IS NULL
      WHERE p.document_id = $1 AND p.deleted_at IS NULL`,
    [documentId]
  );
  return rows[0] ?? null;
}

/** The article of a document, for someone with a role on its Website; else null. */
export async function postOfDocument(
  userId: string,
  documentId: string
): Promise<SitePostOfDocument | null> {
  const row = await liveArticleOf(documentId);
  if (!row) return null;
  const access = await requireSiteRole(row.site_id, userId, 'viewer');
  if (typeof access === 'string') return null;
  return {
    siteId: row.site_id,
    postId: row.post_id,
    siteTitle: row.site_title || row.subdomain,
    subdomain: row.subdomain,
    sitePublished: row.site_published === true,
    role: access.role,
  };
}

/**
 * For the document's owner without a role on the Website (the caller asks `postOfDocument`
 * first): which article to delete. `siteTitle` is what the refused document delete names anyway.
 */
export async function ownedArticleOfDocument(
  userId: string,
  documentId: string
): Promise<OwnedArticle | null> {
  const row = await liveArticleOf(documentId);
  if (!row || !isDocumentOwner(row, userId)) return null;
  return {
    siteId: row.site_id,
    postId: row.post_id,
    siteTitle: row.site_title || row.subdomain,
    siteTrashed: row.site_trashed,
    status: row.status,
  };
}
