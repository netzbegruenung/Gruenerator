/**
 * Canvas documents repository.
 *
 * Canvas state reuses the `collaborative_documents` ACL/Yjs/sharing pipeline
 * (document_subtype='canvas'); canvas-specific columns live in the 1:1 sidecar
 * `canvas_documents`. The permission joins (jsonb `permissions ? userId`, the
 * group_content_shares subquery, `checkDocumentAccess`, the clone transaction)
 * are kept as raw SQL — porting them to the Drizzle query builder would be
 * high-risk for no type gain. The gain here is typing every result against the
 * Drizzle-inferred row types instead of the hand-written row interfaces the
 * legacy controllers carried.
 */

import { type CanvasDocument, type CanvasListItem } from '@gruenerator/contracts';
import { shareTokenFromDownloadUrl } from '@gruenerator/shared/media-library/shareUrl';
import { type InferSelectModel } from 'drizzle-orm';
import { type PoolClient } from 'pg';

import { type canvasDocuments } from '../../database/schema/canvas.js';
import { type collaborative_documents } from '../../database/schema/collaborative.js';
import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import {
  autoGrantSharePermission,
  canWriteDocument,
  checkDocumentAccess,
  type DocumentAccessSubject,
  type DocumentWriteSubject,
} from '../../routes/docs/documentAccess.js';
import { type DocumentPermissions } from '../../routes/docs/types.js';
import { crossesFormatCategory } from '../../routes/exports/pageConstants.js';
import { likeContainsPattern } from '../../utils/sqlLike.js';
import {
  trashCollaborativeDocument,
  type QueryRunner,
} from '../docs/CollaborativeDocumentService.js';
import { type TxQuery } from '../groups/createInGroup.js';
import { canvasThumbnailForClient } from '../media/thumbnailUrl.js';
import { type UploadSource } from '../sharedMediaService.js';

export const CANVAS_SUBTYPE = 'canvas';

/** Folienformat (`slide-16-9`): Canvas-Zeilen darin sind Präsentationen, keine Sharepics. */
export const slideCanvasExists = (alias: string): string =>
  `EXISTS (SELECT 1 FROM canvas_documents sc WHERE sc.document_id = ${alias}.id AND sc.format = 'slide-16-9')`;
const DEFAULT_CANVAS_FORMAT = 'post-portrait';

const db = getPostgresInstance();
const runQuery: QueryRunner = <T>(sql: string, params?: unknown[]) =>
  db.query(sql, params) as Promise<T[]>;

type CollabRow = InferSelectModel<typeof collaborative_documents>;
type SidecarRow = InferSelectModel<typeof canvasDocuments>;

/**
 * The shape returned by the canvas list/get JOIN — composed from the inferred
 * row types of both tables plus the profiles join, so it follows the schemas
 * automatically. jsonb/timestamp columns come back parsed/`Date` from pg.
 */
type CanvasJoinedRow = Pick<
  CollabRow,
  | 'id'
  | 'title'
  | 'created_by'
  | 'created_at'
  | 'updated_at'
  | 'permissions'
  | 'is_public'
  | 'share_mode'
> &
  Pick<
    SidecarRow,
    | 'template_type'
    | 'base_template_id'
    | 'thumbnail_url'
    | 'page_count'
    | 'initial_state'
    | 'format'
  > & { creator_name: string | null };

/**
 * List projection: everything except `initial_state` — the full canvas JSONB
 * would make the list response scale with total canvas count for metadata-only
 * consumers.
 */
const CANVAS_LIST_SELECT_COLUMNS = `
  cd.id, cd.title, cd.created_by, cd.created_at, cd.updated_at,
  cd.permissions, cd.is_public, cd.share_mode,
  cdoc.template_type, cdoc.base_template_id, cdoc.thumbnail_url,
  cdoc.page_count, cdoc.format,
  p.display_name AS creator_name
`;

/** Full column list for single-document reads (get/create/clone). */
const CANVAS_SELECT_COLUMNS = `${CANVAS_LIST_SELECT_COLUMNS}, cdoc.initial_state`;

/**
 * Hides the frozen "… (Vorlage)" snapshots that `fromCanvas` creates behind
 * every Grünerator-Vorlage: they are owned by the creator but are an
 * implementation detail of the template, not a document anyone edits. Every
 * list that can contain canvases (aliased `cd`) needs it. Matched via
 * `content_data->>'canvasId'` (the snapshot) and NOT
 * `metadata.source_canvas_id`, which points at the still-live original the
 * user very much does want to see. Single reads (`getCanvas`, `cloneCanvas`)
 * use their own queries, so using a template stays unaffected.
 */
export const NOT_VORLAGE_SNAPSHOT = `NOT EXISTS (
    SELECT 1 FROM user_templates ut
    WHERE ut.type = 'template'
      AND ut.template_type = 'gruenerator'
      AND ut.content_data->>'canvasId' = cd.id::text
  )`;

/**
 * Canonical ACL predicate for canvas documents: owned, directly shared, or
 * group-shared. Parameter slots: $1 = document_subtype, $2/$3 = userId.
 * Shared with the workplace recent-activity feed so the two surfaces can't
 * drift on who sees which canvases.
 */
export const CANVAS_ACCESS_WHERE = `
  cd.document_subtype = $1
  AND cd.is_deleted = false
  AND (
    cd.created_by = $2
    OR cd.permissions ? $3::text
    OR cd.id IN (
      SELECT gcs.content_id::uuid
      FROM group_content_shares gcs
      INNER JOIN group_memberships gm
        ON gm.group_id = gcs.group_id AND gm.user_id = $2 AND gm.is_active = TRUE
      INNER JOIN groups lg ON lg.id = gm.group_id AND lg.deleted_at IS NULL
      WHERE gcs.content_type = 'collaborative_documents'
    )
  )
  AND ${NOT_VORLAGE_SNAPSHOT}
`;

/** node-postgres returns `Date` for timestamptz; the contract serializes ISO strings. */
function toIso(value: Date | string | null): string {
  if (value instanceof Date) return value.toISOString();
  return value ?? '';
}

/**
 * Map a Drizzle-inferred row to the `DocumentAccessSubject` shape
 * `checkDocumentAccess` expects. jsonb→typed and text→enum are boundary casts;
 * the columns carry these shapes by construction.
 */
function toAccessSubject(row: {
  id: string;
  created_by: string | null;
  permissions: Record<string, unknown> | null;
  is_public: boolean | null;
  share_mode: string | null;
}): DocumentAccessSubject {
  return {
    id: row.id,
    created_by: row.created_by ?? '',
    permissions: row.permissions as DocumentPermissions | null,
    is_public: row.is_public ?? false,
    ...(row.share_mode
      ? { share_mode: row.share_mode as DocumentAccessSubject['share_mode'] }
      : {}),
  };
}

/** Map a joined list row (no initial_state) to the API contract type. */
function rowToCanvasListItem(row: Omit<CanvasJoinedRow, 'initial_state'>): CanvasListItem {
  return {
    id: row.id,
    title: row.title,
    // created_by is nominally nullable in the schema but always set for canvas rows.
    created_by: row.created_by ?? '',
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
    // jsonb is structurally unknown at the DB boundary; the column carries the
    // DocumentPermissions shape by construction.
    permissions: (row.permissions as DocumentPermissions | null) ?? null,
    is_public: row.is_public ?? false,
    template_type: row.template_type,
    base_template_id: row.base_template_id,
    // Read/write asymmetry, deliberate: the COLUMN keeps storing what web
    // writes (`/api/share/<token>/download`), but reads substitute a signed
    // thumbs URL. The stored URL requires auth, so clients that render it in an
    // <img>/<Image> — every mobile surface — got nothing. Keeping the field NAME
    // means the already-shipped app starts working without a release.
    //
    // Full size rather than a tile, because the mobile canvas viewer downloads
    // exactly this URL into the photo gallery.
    thumbnail_url: canvasThumbnailForClient(row.id, row.thumbnail_url, {}),
    page_count: row.page_count,
    format: row.format,
    ...(row.share_mode ? { share_mode: row.share_mode as CanvasDocument['share_mode'] } : {}),
    ...(row.creator_name != null ? { creator_name: row.creator_name } : {}),
  };
}

/** Map a fully joined row to the API contract type. */
function rowToCanvasDocument(row: CanvasJoinedRow): CanvasDocument {
  return { ...rowToCanvasListItem(row), initial_state: row.initial_state };
}

// ── Reads ──────────────────────────────────────────────────────────────────

export async function listCanvases(userId: string): Promise<CanvasListItem[]> {
  const rows = (await db.query(
    `SELECT ${CANVAS_LIST_SELECT_COLUMNS}
     FROM collaborative_documents cd
     INNER JOIN canvas_documents cdoc ON cdoc.document_id = cd.id
     LEFT JOIN profiles p ON cd.created_by = p.id
     WHERE ${CANVAS_ACCESS_WHERE}
     ORDER BY cd.updated_at DESC`,
    [CANVAS_SUBTYPE, userId, userId]
  )) as Omit<CanvasJoinedRow, 'initial_state'>[];

  return rows.map(rowToCanvasListItem);
}

/**
 * Title search for the unified `/api/global-search` endpoint. Reuses
 * `CANVAS_ACCESS_WHERE` so search visibility can't drift from `listCanvases`.
 */
export async function searchCanvases(
  userId: string,
  query: string,
  limit: number
): Promise<CanvasListItem[]> {
  const rows = (await db.query(
    `SELECT ${CANVAS_LIST_SELECT_COLUMNS}
     FROM collaborative_documents cd
     INNER JOIN canvas_documents cdoc ON cdoc.document_id = cd.id
     LEFT JOIN profiles p ON cd.created_by = p.id
     WHERE ${CANVAS_ACCESS_WHERE}
       AND cd.title ILIKE $4
     ORDER BY cd.updated_at DESC
     LIMIT $5`,
    [CANVAS_SUBTYPE, userId, userId, likeContainsPattern(query), limit]
  )) as Omit<CanvasJoinedRow, 'initial_state'>[];

  return rows.map(rowToCanvasListItem);
}

/**
 * Whether this canvas is the frozen snapshot behind a Grünerator-Vorlage.
 * Plain sharepics are shared with people only behind a login, never by public
 * link; a Vorlage's owner may still publish its snapshot (ShareVorlageDialog).
 */
export async function isVorlageSnapshotCanvas(id: string): Promise<boolean> {
  const rows = (await db.query(
    `SELECT 1 FROM user_templates ut
     WHERE ut.type = 'template'
       AND ut.template_type = 'gruenerator'
       AND ut.content_data->>'canvasId' = $1
     LIMIT 1`,
    [id]
  )) as unknown[];
  return rows.length > 0;
}

type GetResult =
  { kind: 'ok'; canvas: CanvasDocument } | { kind: 'not_found' } | { kind: 'forbidden' };

/**
 * `joinViaLink`: opening the canvas from a shared link ("Mit Anmeldung")
 * enrolls the visitor as a collaborator, exactly like opening a document does,
 * so they show up in the owner's share dialog and in their own canvas list.
 * Only the studio's open read passes it — the many internal access checks
 * through this function must not enroll anyone. The returned canvas already
 * carries the new entry, so an editor link is editable on the very first load.
 * A Vorlage's snapshot is never enrolled into: every logged-in user may read
 * a gallery Vorlage, and its ACL would otherwise collect each one of them.
 */
export async function getCanvas(
  id: string,
  userId: string,
  options: { joinViaLink?: boolean } = {}
): Promise<GetResult> {
  const rows = (await db.query(
    `SELECT ${CANVAS_SELECT_COLUMNS}, cd.share_permission
     FROM collaborative_documents cd
     INNER JOIN canvas_documents cdoc ON cdoc.document_id = cd.id
     LEFT JOIN profiles p ON cd.created_by = p.id
     WHERE cd.id = $1 AND cd.document_subtype = $2 AND cd.is_deleted = false`,
    [id, CANVAS_SUBTYPE]
  )) as (CanvasJoinedRow & Pick<CollabRow, 'share_permission'>)[];

  const row = rows[0];
  if (!row) return { kind: 'not_found' };

  const subject = toAccessSubject(row);
  const access = await checkDocumentAccess(subject, userId);
  if (!access.hasAccess) return { kind: 'forbidden' };

  const canvas = rowToCanvasDocument(row);
  const wouldJoin =
    options.joinViaLink &&
    (row.share_mode === 'authenticated' || row.share_mode === 'public') &&
    row.created_by !== userId &&
    !subject.permissions?.[userId];
  if (wouldJoin && !(await isVorlageSnapshotCanvas(id))) {
    const entry = autoGrantSharePermission(
      {
        ...subject,
        ...(row.share_permission === 'viewer' || row.share_permission === 'editor'
          ? { share_permission: row.share_permission }
          : {}),
      },
      userId
    );
    if (entry) canvas.permissions = { ...(canvas.permissions ?? {}), [userId]: entry };
  }
  canvas.can_edit = await canWriteDocument({ ...row, permissions: canvas.permissions }, userId);

  return { kind: 'ok', canvas };
}

// ── Create ───────────────────────────────────────────────────────────────────

export interface CreateCanvasInput {
  title?: string;
  template_type: string;
  base_template_id?: string;
  initial_state?: Record<string, unknown>;
  page_count?: number;
  format?: string;
}

export async function createCanvas(
  userId: string,
  input: CreateCanvasInput,
  /** Eine offene Transaktion (`createInGroup`); ohne sie der Pool. */
  query: TxQuery = (text, params) => db.query(text, params)
): Promise<CanvasDocument> {
  const {
    title = 'Neuer Canvas',
    template_type,
    base_template_id,
    initial_state = {},
    page_count = 1,
    format = DEFAULT_CANVAS_FORMAT,
  } = input;

  const docRows = (await query(
    `INSERT INTO collaborative_documents
       (title, content, created_by, last_edited_by, document_subtype, is_public)
     VALUES ($1, $2, $3, $3, $4, false)
     RETURNING id, title, created_by, created_at, updated_at, permissions, is_public, share_mode`,
    [title, '', userId, CANVAS_SUBTYPE]
  )) as Array<
    Pick<
      CollabRow,
      | 'id'
      | 'title'
      | 'created_by'
      | 'created_at'
      | 'updated_at'
      | 'permissions'
      | 'is_public'
      | 'share_mode'
    >
  >;
  const doc = docRows[0];

  const sidecarRows = (await query(
    `INSERT INTO canvas_documents
       (document_id, template_type, base_template_id, page_count, initial_state, format)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING template_type, base_template_id, thumbnail_url, page_count, initial_state, format`,
    [
      doc.id,
      template_type,
      base_template_id ?? null,
      page_count,
      JSON.stringify(initial_state),
      format,
    ]
  )) as Array<
    Pick<
      SidecarRow,
      | 'template_type'
      | 'base_template_id'
      | 'thumbnail_url'
      | 'page_count'
      | 'initial_state'
      | 'format'
    >
  >;

  // The creator is the owner. Callers seed the studio's ['canvas', id] cache
  // from this response, so without can_edit the owner would open read-only.
  return {
    ...rowToCanvasDocument({ ...doc, ...sidecarRows[0], creator_name: null }),
    can_edit: true,
  };
}

// ── Update / delete (permission-gated) ───────────────────────────────────────

type MutationResult = { kind: 'ok' } | { kind: 'not_found' } | { kind: 'forbidden' };

async function loadWriteSubject(id: string): Promise<DocumentWriteSubject | null> {
  const rows = (await db.query(
    `SELECT id, created_by, permissions, is_public, share_mode, share_permission
     FROM collaborative_documents
     WHERE id = $1 AND document_subtype = $2 AND is_deleted = false`,
    [id, CANVAS_SUBTYPE]
  )) as DocumentWriteSubject[];
  return rows[0] ?? null;
}

export interface UpdateCanvasInput {
  title?: string;
  thumbnail_url?: string;
  page_count?: number;
  format?: string;
}

/**
 * Resolve whether `userId` may WRITE the canvas, independent of the update
 * payload — the same rule as the collab connection (`canWriteDocument`). Use
 * this to gate mutating operations that don't go through updateCanvas (e.g.
 * version restore), so read-only viewers of a shared or public canvas cannot
 * mutate it.
 */
export async function checkCanvasWriteAccess(id: string, userId: string): Promise<MutationResult> {
  const row = await loadWriteSubject(id);
  if (!row) return { kind: 'not_found' };
  if (!(await canWriteDocument(row, userId))) return { kind: 'forbidden' };

  return { kind: 'ok' };
}

/**
 * Would setting `format` move this canvas between digital and print? The
 * same invariant as resize. Caller must have checked write access.
 */
export async function formatChangeCrossesCategory(id: string, format: string): Promise<boolean> {
  const rows = (await db.query('SELECT format FROM canvas_documents WHERE document_id = $1', [
    id,
  ])) as Array<{ format: string | null }>;
  return crossesFormatCategory(rows[0]?.format ?? null, format);
}

export async function updateCanvas(
  id: string,
  userId: string,
  patch: UpdateCanvasInput
): Promise<MutationResult | { kind: 'category_mismatch' }> {
  const access = await checkCanvasWriteAccess(id, userId);
  if (access.kind !== 'ok') return access;

  const { title, thumbnail_url, page_count, format } = patch;

  if (format !== undefined && (await formatChangeCrossesCategory(id, format))) {
    return { kind: 'category_mismatch' };
  }

  let replacedThumbnailUrl: string | null = null;
  if (thumbnail_url !== undefined) {
    const prev = (await db.query(
      'SELECT thumbnail_url FROM canvas_documents WHERE document_id = $1',
      [id]
    )) as Array<{ thumbnail_url: string | null }>;
    const prevUrl = prev[0]?.thumbnail_url ?? null;
    if (prevUrl && prevUrl !== thumbnail_url) replacedThumbnailUrl = prevUrl;
  }

  if (title !== undefined) {
    await db.query(
      `UPDATE collaborative_documents
       SET title = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [title, id]
    );
  }

  if (thumbnail_url !== undefined || page_count !== undefined || format !== undefined) {
    const sidecarUpdates: string[] = ['updated_at = CURRENT_TIMESTAMP'];
    const sidecarValues: unknown[] = [];
    let idx = 1;
    if (thumbnail_url !== undefined) {
      sidecarUpdates.push(`thumbnail_url = $${idx++}`);
      sidecarValues.push(thumbnail_url);
    }
    if (page_count !== undefined) {
      sidecarUpdates.push(`page_count = $${idx++}`);
      sidecarValues.push(page_count);
    }
    if (format !== undefined) {
      sidecarUpdates.push(`format = $${idx++}`);
      sidecarValues.push(format);
    }
    sidecarValues.push(id);
    await db.query(
      `UPDATE canvas_documents SET ${sidecarUpdates.join(', ')} WHERE document_id = $${idx}`,
      sidecarValues
    );
  }

  if (replacedThumbnailUrl) {
    void deleteReplacedThumbnailShare(replacedThumbnailUrl).catch((err) => {
      console.warn('[canvasRepository] Failed to delete replaced thumbnail share:', err);
    });
  }

  return { kind: 'ok' };
}

/** What `updateCanvasThumbnail` uploads with; any other share is not a thumbnail of ours. */
const CANVAS_THUMBNAIL_SOURCES = [
  'canvas-thumbnail',
  'canvas-mint-thumbnail',
  'chat-sharepic-thumbnail',
] as const satisfies readonly UploadSource[];

/**
 * Thumbnail refreshes mint a new share per render (immutable-cache URLs), so
 * the superseded one must go or internal rows accumulate unbounded — they are
 * exempt from enforceUserLimit. Only internal artifacts (is_library_item =
 * FALSE) are ever deleted; a library image someone set as thumbnail survives.
 * The URL is client-written and collaborators refresh it, so no owner check
 * applies — the upload source is the guard: a gallery item's share set as a
 * thumbnail must never go with it.
 * The delete is a purge, not a trash: no listing shows internal rows, so a
 * Papierkorb entry could never be restored.
 */
export async function deleteReplacedThumbnailShare(url: string): Promise<void> {
  const token = shareTokenFromDownloadUrl(url);
  if (!token) return;

  const { getSharedMediaService } = await import('../../routes/share/shareServices.js');
  const service = await getSharedMediaService();
  await service.purgeInternalShare(token, null, CANVAS_THUMBNAIL_SOURCES);
}

/** Moves the canvas to the Papierkorb; the purge removes it for good. */
export async function deleteCanvas(id: string, userId: string): Promise<MutationResult> {
  const result = await trashCollaborativeDocument(runQuery, id, userId, [CANVAS_SUBTYPE]);
  return { kind: result.status };
}

// ── Resize (duplicate-with-format) ───────────────────────────────────────────

type ResizeResult =
  | { kind: 'ok'; newCanvasId: string }
  | { kind: 'not_found' }
  | { kind: 'forbidden' }
  | { kind: 'category_mismatch' };

type CanvasResizeSourceRow = Pick<CollabRow, 'id' | 'title' | 'created_by'> &
  Pick<
    SidecarRow,
    'template_type' | 'base_template_id' | 'page_count' | 'initial_state' | 'format'
  >;

/** Caller must validate `formatId` (e.g. `getServerFormat`) before calling. */
export async function resizeCanvas(
  id: string,
  userId: string,
  formatId: string,
  titleOverride?: string
): Promise<ResizeResult> {
  const sourceRows = (await db.query(
    `SELECT cd.id, cd.title, cd.created_by,
            cdoc.template_type, cdoc.base_template_id, cdoc.page_count, cdoc.initial_state,
            cdoc.format
     FROM collaborative_documents cd
     INNER JOIN canvas_documents cdoc ON cdoc.document_id = cd.id
     WHERE cd.id = $1 AND cd.document_subtype = $2 AND cd.is_deleted = false`,
    [id, CANVAS_SUBTYPE]
  )) as CanvasResizeSourceRow[];

  const source = sourceRows[0];
  if (!source) return { kind: 'not_found' };

  // Read access (owner OR explicit permission entry) is sufficient to duplicate.
  const accessRows = (await db.query(
    `SELECT 1 FROM collaborative_documents
     WHERE id = $1 AND document_subtype = $2 AND is_deleted = false
       AND (created_by = $3 OR permissions ? $3::text)
     LIMIT 1`,
    [id, CANVAS_SUBTYPE, userId]
  )) as Array<unknown>;
  if (accessRows.length === 0) return { kind: 'forbidden' };

  // A print sheet is measured in mm with bleed; a digital one is not.
  if (crossesFormatCategory(source.format, formatId)) {
    return { kind: 'category_mismatch' };
  }

  const newTitle = titleOverride ?? `${source.title} (${formatId})`;

  const docRows = (await db.query(
    `INSERT INTO collaborative_documents
       (title, content, created_by, last_edited_by, document_subtype, is_public)
     VALUES ($1, $2, $3, $3, $4, false)
     RETURNING id`,
    [newTitle, '', userId, CANVAS_SUBTYPE]
  )) as Array<{ id: string }>;
  const newDocumentId = docRows[0].id;

  await db.query(
    `INSERT INTO canvas_documents
       (document_id, template_type, base_template_id, page_count, initial_state, format)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      newDocumentId,
      source.template_type,
      source.base_template_id,
      source.page_count,
      JSON.stringify(source.initial_state ?? {}),
      formatId,
    ]
  );

  return { kind: 'ok', newCanvasId: newDocumentId };
}

/**
 * Mark a canvas as a read-only gallery template: any authenticated user may
 * read it (so `cloneCanvas` succeeds for the gallery "use" action), but
 * `share_permission='viewer'` denies write access — the frozen snapshot can be
 * cloned but never edited by others (see `checkDocumentWriteAccess`).
 *
 * Only lifts a still-private snapshot. A Vorlage's owner can widen the same
 * snapshot to `share_mode='public'` through the normal document share dialog;
 * submitting it to the gallery afterwards must not silently narrow that link
 * back down to "Anmeldung nötig".
 */
export async function markCanvasAsGalleryTemplate(id: string): Promise<void> {
  await db.query(
    `UPDATE collaborative_documents
     SET share_mode = 'authenticated', share_permission = 'viewer',
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $1 AND document_subtype = $2
       AND COALESCE(share_mode, 'private') = 'private'`,
    [id, CANVAS_SUBTYPE]
  );
}

// ── Clone ─────────────────────────────────────────────────────────────────────

type CloneResult =
  | {
      kind: 'ok';
      newCanvasId: string;
      accessMethod?: string;
      templateType: string;
      /** What the copy was built from (live state plus clone metadata), for seeding its Yjs doc. */
      seededState: Record<string, unknown>;
    }
  | { kind: 'not_found' }
  | { kind: 'forbidden' };

type CanvasCloneSourceRow = Pick<
  CollabRow,
  'id' | 'title' | 'created_by' | 'permissions' | 'is_public' | 'share_mode'
> &
  Pick<SidecarRow, 'template_type' | 'base_template_id' | 'page_count' | 'format'>;

/** Reads a canvas's live state (`getCanvasSnapshotState`); injected so the repository stays DB-only. */
type CanvasLiveStateReader = (
  canvasId: string
) => Promise<{ state: Record<string, unknown>; pageCount: number | null }>;

/**
 * Copies a canvas. The copy carries what the editor holds, read through `readLiveState` once
 * access is confirmed; the `initial_state` mirror is only what that reader falls back to when no
 * Yjs document exists. A refusal it throws (document newer than the server) reaches the caller.
 */
export async function cloneCanvas(
  id: string,
  userId: string,
  readLiveState: CanvasLiveStateReader
): Promise<CloneResult> {
  const sourceRows = (await db.query(
    `SELECT cd.id, cd.title, cd.created_by, cd.permissions, cd.is_public, cd.share_mode,
            cdoc.template_type, cdoc.base_template_id, cdoc.page_count, cdoc.format
     FROM collaborative_documents cd
     INNER JOIN canvas_documents cdoc ON cdoc.document_id = cd.id
     WHERE cd.id = $1 AND cd.document_subtype = $2 AND cd.is_deleted = false`,
    [id, CANVAS_SUBTYPE]
  )) as CanvasCloneSourceRow[];

  const source = sourceRows[0];
  if (!source) return { kind: 'not_found' };

  const access = await checkDocumentAccess(toAccessSubject(source), userId);
  if (!access.hasAccess) return { kind: 'forbidden' };

  const live = await readLiveState(id);
  const sourceState = live.state;
  const seededState: Record<string, unknown> = {
    ...sourceState,
    metadata: {
      ...((sourceState.metadata as Record<string, unknown>) ?? {}),
      cloned_from_template_id: source.id,
      cloned_at: new Date().toISOString(),
    },
  };

  const newCanvasId = await db.transaction(async (client: PoolClient) => {
    const docResult = await client.query<{ id: string }>(
      `INSERT INTO collaborative_documents
         (title, content, created_by, last_edited_by, document_subtype, is_public)
       VALUES ($1, $2, $3, $3, $4, false)
       RETURNING id`,
      [`Kopie: ${source.title}`, '', userId, CANVAS_SUBTYPE]
    );
    const newDocumentId = docResult.rows[0].id;

    await client.query(
      `INSERT INTO canvas_documents
         (document_id, template_type, base_template_id, page_count, initial_state, format)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        newDocumentId,
        source.template_type,
        source.base_template_id,
        live.pageCount ?? source.page_count,
        JSON.stringify(seededState),
        source.format,
      ]
    );

    return newDocumentId;
  });

  return {
    kind: 'ok',
    newCanvasId,
    accessMethod: access.accessMethod,
    templateType: source.template_type,
    seededState,
  };
}
