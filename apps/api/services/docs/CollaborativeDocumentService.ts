/**
 * Shared rename / trash / access logic for the polymorphic
 * `collaborative_documents` table (docs, sheets, presentations, boards, …).
 *
 * Previously this logic was hand-rolled in three places (documentController.ts
 * PUT/DELETE and boardsContractRouter.ts update/delete) with subtly different
 * SQL and a subtype allowlist that accidentally let the /docs route mutate
 * boards. This service is the single implementation; each caller passes the
 * `allowedSubtypes` scope it owns (docs → DOCS_ONLY_SUBTYPES, boards → ['boards']),
 * which is what keeps cross-type mutation impossible.
 *
 * Functions take an injectable `QueryRunner` so the access/permission branches
 * are unit-testable without a live database; `trashCollaborativeDocument` needs
 * a transaction and opens its own.
 */

import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { deleteStoredFile } from '../../routes/boards/boardAttachmentStorage.js';
import { reportBackgroundError } from '../../utils/reportBackgroundError.js';
import { closeCollabRooms } from '../collab/hocuspocusInternal.js';
import { type TrashCursor, trashKeysetWhere, trashOrderBy } from '../trash/trashCursor.js';

import { canWriteDocument, type DocumentWriteSubject } from './documentAccess.js';

export type QueryRunner = <T = Record<string, unknown>>(
  sql: string,
  params?: unknown[]
) => Promise<T[]>;

/**
 * A trashed document's chunks must stop being found. Best effort: the index
 * worker also sweeps index rows of trashed documents, so a failure here only
 * delays the cleanup. Restore needs nothing — no index row means due again.
 */
async function dropCollabSearchIndex(id: string): Promise<void> {
  try {
    const { removeCollabIndex } = await import('./collabSearchIndex.js');
    await removeCollabIndex(id);
  } catch (error) {
    reportBackgroundError(error, { job: 'collab-search-index-drop', docId: id });
  }
}

export interface PermissionEntry {
  level: 'owner' | 'editor' | 'viewer';
}

export interface CollabDocRow {
  id: string;
  /** Null once the creator's account is gone and the document stayed. */
  created_by: string | null;
  permissions: Record<string, PermissionEntry> | null;
  [key: string]: unknown;
}

export type EditAccess =
  | { status: 'not_found' }
  | { status: 'forbidden' }
  | { status: 'ok'; document: CollabDocRow; isOwner: boolean };

/**
 * Resolve edit access to a collaborative document within `allowedSubtypes`.
 * Who may edit is `canWriteDocument`, the rule of the live connection.
 */
export async function checkEditAccess(
  runQuery: QueryRunner,
  id: string,
  userId: string,
  allowedSubtypes: string[]
): Promise<EditAccess> {
  const rows = await runQuery<CollabDocRow & DocumentWriteSubject>(
    'SELECT * FROM collaborative_documents WHERE id = $1 AND document_subtype = ANY($2::text[]) AND is_deleted = false',
    [id, allowedSubtypes]
  );
  if (rows.length === 0) return { status: 'not_found' };

  const document = rows[0];
  if (!(await canWriteDocument(document, userId))) return { status: 'forbidden' };
  const isOwner =
    document.created_by === userId || document.permissions?.[userId]?.level === 'owner';
  return { status: 'ok', document, isOwner };
}

export interface UpdateFields {
  // `| undefined` is deliberate: the HTTP boundary (ts-rest nullish body) hands
  // us present-but-undefined keys, which exactOptionalPropertyTypes forbids
  // otherwise. Undefined and null are both treated as "not provided" below.
  title?: string | null | undefined;
  folder_id?: string | null | undefined;
  content?: string | null | undefined;
}

export type UpdateResult =
  { status: 'not_found' } | { status: 'forbidden' } | { status: 'ok'; document: CollabDocRow };

/**
 * Update a document's metadata/editor state after an edit-access check.
 * `null`/`undefined` fields are treated as "not provided" (skipped) — the HTTP
 * layer sends `null` for unset optional fields.
 */
export async function updateCollaborativeDocument(
  runQuery: QueryRunner,
  id: string,
  userId: string,
  allowedSubtypes: string[],
  fields: UpdateFields
): Promise<UpdateResult> {
  const access = await checkEditAccess(runQuery, id, userId, allowedSubtypes);
  if (access.status !== 'ok') return access;
  // The folder is the owner's filing. An unchanged value passes, so it may be sent along.
  if (
    !access.isOwner &&
    fields.folder_id !== undefined &&
    fields.folder_id !== access.document.folder_id
  ) {
    return { status: 'forbidden' };
  }

  const setClauses: string[] = [];
  const values: unknown[] = [];
  let i = 1;

  if (fields.title != null) {
    setClauses.push(`title = $${i++}`);
    values.push(fields.title);
  }
  if (fields.folder_id !== undefined) {
    setClauses.push(`folder_id = $${i++}`);
    values.push(fields.folder_id);
  }
  if (fields.content != null) {
    setClauses.push(`content = $${i++}`);
    values.push(fields.content);
    setClauses.push(`last_edited_by = $${i++}`);
    values.push(userId);
    setClauses.push('last_edited_at = CURRENT_TIMESTAMP');
    setClauses.push('updated_at = CURRENT_TIMESTAMP');
  }
  if (setClauses.length === 0) return { status: 'ok', document: access.document };

  values.push(id);
  const rows = await runQuery<CollabDocRow>(
    `UPDATE collaborative_documents SET ${setClauses.join(', ')} WHERE id = $${i} RETURNING *`,
    values
  );
  return { status: 'ok', document: rows[0] };
}

export type DeleteResult = { status: 'not_found' } | { status: 'forbidden' } | { status: 'ok' };

/**
 * Delete rights: the creator or a `level: 'owner'` permission entry. Trash,
 * restore and purge-now all ask exactly this.
 */
export function isDocumentOwner(
  document: Pick<CollabDocRow, 'created_by' | 'permissions'>,
  userId: string
): boolean {
  return document.created_by === userId || document.permissions?.[userId]?.level === 'owner';
}

export type TrashDocumentResult =
  | DeleteResult
  /** The document backs a live blog article, so it stays. */
  | { status: 'linked_article'; siteTitle: string; siteTrashed: boolean };

export function linkedArticleMessage({
  siteTitle,
  siteTrashed,
}: {
  siteTitle: string;
  siteTrashed: boolean;
}): string {
  const site = siteTrashed ? `${siteTitle} (im Papierkorb)` : siteTitle;
  return `Dieses Dokument ist ein Artikel auf ${site}. Lösche zuerst den Artikel.`;
}

/**
 * Move a collaborative document to the Papierkorb. Owner only, and never while a
 * live article points at it, also not one of a trashed Website.
 *
 * The one door there for a person; `purgeOrphanedDocuments` below sets `is_deleted = true`
 * too. The CHECK `collaborative_documents_trash_pair` requires `deleted_at` to move with it,
 * so a stray `SET is_deleted = true` fails with 23514. `allowedSubtypes`
 * scopes the call to the caller's route (docs must not delete boards); `null`
 * means any subtype.
 */
export async function trashCollaborativeDocument(
  id: string,
  userId: string,
  allowedSubtypes: string[] | null
): Promise<TrashDocumentResult> {
  const result = await getPostgresInstance().transaction(
    async (client): Promise<TrashDocumentResult> => {
      // Lock order: document, then article, as `connectDocument`.
      const { rows } = await client.query<Pick<CollabDocRow, 'created_by' | 'permissions'>>(
        `SELECT created_by, permissions FROM collaborative_documents
         WHERE id = $1 AND ($2::text[] IS NULL OR document_subtype = ANY($2::text[])) AND is_deleted = false
         FOR UPDATE`,
        [id, allowedSubtypes]
      );
      if (!rows[0]) return { status: 'not_found' };
      if (!isDocumentOwner(rows[0], userId)) return { status: 'forbidden' };

      // Its own statement: a new snapshot, which sees an article that was connected
      // while we waited for the lock. A trashed Website's article counts too.
      const { rows: articles } = await client.query<{
        site_title: string | null;
        subdomain: string;
        site_trashed: boolean;
      }>(
        `SELECT us.site_title, us.subdomain, us.deleted_at IS NOT NULL AS site_trashed
         FROM site_posts p JOIN user_sites us ON us.id = p.site_id
         WHERE p.document_id = $1 AND p.deleted_at IS NULL`,
        [id]
      );
      const article = articles[0];
      if (article) {
        return {
          status: 'linked_article',
          siteTitle: article.site_title || article.subdomain,
          siteTrashed: article.site_trashed,
        };
      }

      await client.query(
        `UPDATE collaborative_documents
         SET is_deleted = true, deleted_at = now(), updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND is_deleted = false`,
        [id]
      );
      return { status: 'ok' };
    }
  );
  if (result.status === 'ok') {
    // Open editors would otherwise keep editing a trashed document; on reconnect
    // Hocuspocus refuses it.
    void closeCollabRooms([id]);
    void dropCollabSearchIndex(id);
  }
  return result;
}

export interface TrashedCollabDocRow {
  id: string;
  title: string;
  document_subtype: string | null;
  deleted_at: Date;
  deleted_before_trash: boolean;
  /** Format des Canvas-Sidecars (nur Canvas-Zeilen), sonst null. */
  canvas_format: string | null;
}

/**
 * True for rows `zz_20260929_trash_deleted_at.sql` moved in from the old
 * `is_deleted` flag. Their real deletion time is gone: the migration stamped
 * `deleted_at = now()`, and the `updated_at` trigger overwrote the other
 * column that held it. The runner records `applied_at` in the same
 * transaction, so it equals that `now()` exactly.
 */
const DELETED_BEFORE_TRASH_SQL = `COALESCE(deleted_at = (
    SELECT applied_at FROM schema_migrations WHERE filename = 'zz_20260929_trash_deleted_at.sql'
  ), false) AS deleted_before_trash`;

const CANVAS_FORMAT_SQL = `(SELECT cdoc.format FROM canvas_documents cdoc
    WHERE cdoc.document_id = collaborative_documents.id) AS canvas_format`;

export type TrashedLookup =
  { status: 'not_found' } | { status: 'forbidden' } | { status: 'ok'; row: TrashedCollabDocRow };

/** A trashed document the user may restore or purge. */
export async function getTrashedCollaborativeDocument(
  runQuery: QueryRunner,
  id: string,
  userId: string
): Promise<TrashedLookup> {
  const rows = await runQuery<
    TrashedCollabDocRow & Pick<CollabDocRow, 'created_by' | 'permissions'>
  >(
    `SELECT id, title, document_subtype, deleted_at, ${DELETED_BEFORE_TRASH_SQL}, ${CANVAS_FORMAT_SQL}, created_by, permissions
     FROM collaborative_documents WHERE id = $1 AND deleted_at IS NOT NULL`,
    [id]
  );
  if (rows.length === 0) return { status: 'not_found' };
  const { created_by, permissions, ...row } = rows[0];
  if (!isDocumentOwner({ created_by, permissions }, userId)) return { status: 'forbidden' };
  return { status: 'ok', row };
}

/** Undo {@link trashCollaborativeDocument}: both columns back, same rights. */
export async function restoreCollaborativeDocument(
  runQuery: QueryRunner,
  id: string,
  userId: string
): Promise<TrashedLookup> {
  const found = await getTrashedCollaborativeDocument(runQuery, id, userId);
  if (found.status !== 'ok') return found;

  await runQuery(
    `UPDATE collaborative_documents SET is_deleted = false, deleted_at = NULL
     WHERE id = $1 AND deleted_at IS NOT NULL`,
    [id]
  );
  return found;
}

/** {@link isDocumentOwner} in SQL. `$1` is the user id. */
const OWNER_SQL = `(created_by::text = $1 OR permissions -> $1 ->> 'level' = 'owner')`;

export async function listTrashedCollaborativeDocuments(
  runQuery: QueryRunner,
  userId: string,
  opts: { limit: number; before: TrashCursor | null }
): Promise<TrashedCollabDocRow[]> {
  const params: unknown[] = [userId];
  const keyset = trashKeysetWhere('deleted_at', 'id', opts.before, params);
  params.push(opts.limit);
  return runQuery<TrashedCollabDocRow>(
    `SELECT id, title, document_subtype, deleted_at, ${DELETED_BEFORE_TRASH_SQL}, ${CANVAS_FORMAT_SQL}
     FROM collaborative_documents
     WHERE deleted_at IS NOT NULL AND ${OWNER_SQL} AND ${keyset}
     ORDER BY ${trashOrderBy('deleted_at', 'id')}
     LIMIT $${params.length}`,
    params
  );
}

export async function listExpiredCollaborativeDocuments(
  runQuery: QueryRunner,
  cutoff: Date,
  limit: number
): Promise<Array<{ id: string; userId: string | null }>> {
  const rows = await runQuery<{ id: string; created_by: string | null }>(
    `SELECT id, created_by FROM collaborative_documents
     WHERE deleted_at IS NOT NULL AND deleted_at < $1
     ORDER BY deleted_at LIMIT $2`,
    [cutoff, limit]
  );
  return rows.map((r) => ({ id: r.id, userId: r.created_by }));
}

/**
 * Hard-delete a trashed document and everything hanging off it.
 *
 * Order matters: the side-store handles (attachment files, thumbnail share)
 * are read BEFORE the row goes, because the delete cascades their rows away.
 * The delete is conditional — a document restored in the meantime (or never
 * trashed) matches nothing, and then nothing else is touched. After the row is
 * gone every side store is best-effort: a failure is reported, never thrown,
 * because the row cannot come back. `cutoff` null purges any trashed row
 * (purge-now); the worker passes its retention cutoff.
 *
 * Cascades with the row: board_* tables, canvas_documents,
 * canvas_state_versions, chat_thread_canvases, collaborative_documents_init.
 * No FK, cleaned here: PDF-Editor files on disk, Yjs state, group shares, the doc's chat thread
 * (`chat_threads.doc_id`, via `purgeDocThread` so its attachment vectors and
 * recall point go too), board
 * schedules, attachment files and the canvas thumbnail share.
 */
export async function purgeCollaborativeDocument(
  runQuery: QueryRunner,
  id: string,
  cutoff: Date | null
): Promise<boolean> {
  const attachments = await runQuery<{ stored_filename: string }>(
    'SELECT stored_filename FROM board_attachments WHERE board_id = $1',
    [id]
  );
  const thumbnails = await runQuery<{ thumbnail_url: string | null }>(
    'SELECT thumbnail_url FROM canvas_documents WHERE document_id = $1',
    [id]
  );
  const docThreads = await runQuery<{ id: string }>(
    'SELECT id FROM chat_threads WHERE doc_id = $1',
    [id]
  );

  const deleted = await runQuery<{ id: string; document_subtype: string | null }>(
    `DELETE FROM collaborative_documents
     WHERE id = $1 AND deleted_at IS NOT NULL AND ($2::timestamptz IS NULL OR deleted_at < $2)
     RETURNING id, document_subtype`,
    [id, cutoff]
  );
  if (deleted.length === 0) return false;

  const sideStore = async (store: string, work: () => Promise<unknown>): Promise<void> => {
    try {
      await work();
    } catch (error) {
      reportBackgroundError(error, {
        job: 'trash-purge',
        kind: 'collaborative_document',
        id,
        store,
      });
    }
  };

  await sideStore('yjs_document_updates', () =>
    runQuery('DELETE FROM yjs_document_updates WHERE document_id = $1', [id])
  );
  await sideStore('yjs_document_snapshots', () =>
    runQuery('DELETE FROM yjs_document_snapshots WHERE document_id = $1', [id])
  );
  await sideStore('collab_search_points', async () => {
    const { removeCollabIndex } = await import('./collabSearchIndex.js');
    await removeCollabIndex(id);
  });
  await sideStore('group_content_shares', () =>
    runQuery(
      `DELETE FROM group_content_shares
       WHERE content_type IN ('collaborative_documents', 'canvas_template') AND content_id = $1`,
      [id]
    )
  );
  for (const thread of docThreads) {
    await sideStore('chat_threads', async () => {
      const { purgeDocThread } = await import('../../routes/chat/services/threadTrashService.js');
      await purgeDocThread(thread.id, runQuery);
    });
  }
  await sideStore('board_scheduled_runs', () =>
    runQuery('DELETE FROM board_scheduled_runs WHERE board_id = $1', [id])
  );
  for (const { stored_filename } of attachments) {
    await sideStore('board_attachments', () => deleteStoredFile(stored_filename));
  }
  if ((deleted[0] as { document_subtype?: string }).document_subtype === 'pdf') {
    await sideStore('pdf_editor_files', async () => {
      const { removeDocumentFiles } = await import('../pdfEditor/pdfStorage.js');
      await removeDocumentFiles(id);
    });
  }
  const thumbnailUrl = thumbnails[0]?.thumbnail_url;
  if (thumbnailUrl) {
    await sideStore('canvas_thumbnail', async () => {
      const { deleteReplacedThumbnailShare } = await import('../canvas/canvasRepository.js');
      await deleteReplacedThumbnailShare(thumbnailUrl);
    });
  }
  return true;
}

/**
 * After an article, a Website or a project was purged: of these documents, purge the ones
 * nobody can reach any more — no creator, no permission entry of an existing profile, no link,
 * no project share, no article (a trashed one counts). Only account deletion leaves a document
 * without a creator. Best effort: the row that led here is already gone.
 */
export async function purgeOrphanedDocuments(documentIds: Array<string | null>): Promise<void> {
  const db = getPostgresInstance();
  const runQuery: QueryRunner = <T>(sql: string, params?: unknown[]) => db.query<T>(sql, params);
  for (const id of new Set(documentIds)) {
    if (!id) continue;
    try {
      // Check and trash in one statement keeps the window small; it locks out no concurrent
      // insert of a share or an article row.
      const trashed = await runQuery<{ id: string }>(
        `UPDATE collaborative_documents d
            SET is_deleted = true, deleted_at = COALESCE(d.deleted_at, now())
          WHERE d.id = $1 AND d.created_by IS NULL
            AND COALESCE(d.is_public, false) = false
            AND COALESCE(d.share_mode, 'private') = 'private'
            AND NOT EXISTS (
              SELECT 1
                FROM jsonb_object_keys(CASE WHEN jsonb_typeof(d.permissions) = 'object'
                                            THEN d.permissions ELSE '{}'::jsonb END) AS k(key)
                JOIN profiles pr
                  ON pr.id = CASE WHEN k.key ~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$'
                                  THEN k.key::uuid END)
            AND NOT EXISTS (
              SELECT 1 FROM group_content_shares gcs
               WHERE gcs.content_type IN ('collaborative_documents', 'canvas_template')
                 AND gcs.content_id = d.id::text)
            AND NOT EXISTS (SELECT 1 FROM site_posts p WHERE p.document_id = d.id)
          RETURNING d.id`,
        [id]
      );
      if (trashed.length > 0) await purgeCollaborativeDocument(runQuery, id, null);
    } catch (error) {
      reportBackgroundError(error, { job: 'trash-purge', kind: 'collaborative_document', id });
    }
  }
}

/**
 * Account deletion: purge the documents `userId` created and nobody else owns.
 * `created_by` is `ON DELETE SET NULL`, so without this every such document
 * would outlive the profile with no owner — nobody could trash it and the
 * purge worker never sees it. A document with an `owner` permission entry for
 * another existing profile stays; that person owns it from now on.
 *
 * Each document is trashed and purged in one go (account deletion stays hard,
 * no Papierkorb). A failure is reported and the next document goes on, so one
 * broken document cannot block deleting the account. Returns how many went.
 */
export async function purgeSoleOwnedCollaborativeDocuments(
  runQuery: QueryRunner,
  userId: string
): Promise<number> {
  const rows = await runQuery<{ id: string }>(
    `SELECT id FROM collaborative_documents d
     WHERE created_by = $1
       AND NOT EXISTS (
         SELECT 1 FROM jsonb_each(
           CASE WHEN jsonb_typeof(d.permissions) = 'object' THEN d.permissions ELSE '{}'::jsonb END
         ) p
         JOIN profiles pr ON pr.id::text = p.key
         WHERE p.key <> $1::text AND p.value ->> 'level' = 'owner'
       )`,
    [userId]
  );

  let purged = 0;
  for (const { id } of rows) {
    try {
      // Already trashed → not_found; the purge below takes it either way. Documents behind
      // live articles were handed over before; one that is still refused stays, reported.
      const { status } = await trashCollaborativeDocument(id, userId, null);
      if (status === 'linked_article') {
        reportBackgroundError(new Error('document with a live article was not handed over'), {
          job: 'account-deletion',
          kind: 'collaborative_document',
          id,
        });
      }
      if (await purgeCollaborativeDocument(runQuery, id, null)) purged++;
    } catch (error) {
      reportBackgroundError(error, { job: 'account-deletion', kind: 'collaborative_document', id });
    }
  }
  return purged;
}
