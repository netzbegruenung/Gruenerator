import {
  recentKindSchema,
  type RecentItem,
  type RecentKind,
  type RecentsQuery,
  type RecentsResponse,
} from '@gruenerator/contracts';
import {
  buildChatThreadSlug,
  buildNotebookSlug,
  buildVideoProjectSlug,
} from '@gruenerator/shared/utils';

import { NotebookQdrantHelper } from '../../database/services/NotebookQdrantHelper.js';
import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import {
  CANVAS_SUBTYPE,
  NOT_VORLAGE_SNAPSHOT,
  slideCanvasExists,
} from '../../services/canvas/canvasRepository.js';
import { docsAccessWhere, OFFICE_SUBTYPES } from '../../services/docs/constants.js';
import {
  listedThreadSql,
  ownsThreadSql,
  readsThreadSql,
  threadHasSharepicSql,
} from '../../services/groups/projectThreadScope.js';
import { getUsageMap } from '../../services/usage/ItemUsageService.js';
import { VIDEO_SUBTYPE } from '../../services/videoProjects/videoProjectRepository.js';
import { createLogger } from '../../utils/logger.js';

import { BadContentRequest } from './contentController.js';
import { EDITED_VIDEO_PROJECT } from './mediathekQueries.js';
import { NOT_ARCHIVED_BOARD } from './officeQueries.js';

const db = getPostgresInstance();
const log = createLogger('recents');
const notebooks = new NotebookQdrantHelper();

const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 50;

const UNTITLED: Record<RecentKind, string> = {
  chat: 'Neue Unterhaltung',
  doc: 'Unbenanntes Dokument',
  sharepic: 'Unbenanntes Sharepic',
  board: 'Unbenanntes Board',
  video: 'Unbenanntes Video',
  notebook: 'Unbenanntes Notebook',
};

/**
 * One arm per format: kind, id, date, title, slug suffix, subtype, owner.
 * $1 is the user, $2 the office subtypes.
 */
const DOC_ARM = `
  SELECT 'doc' AS kind, cd.id::text AS id, cd.updated_at AS date, cd.title,
         NULL::text AS slug_suffix, cd.document_subtype AS subtype,
         cd.created_by = $1 AS is_owner
  FROM collaborative_documents cd
  WHERE ${docsAccessWhere('$2', '$1')}
    AND cd.document_subtype NOT IN ('boards', 'sheets', 'tabelle', 'presentations')`;

const BOARD_ARM = `
  SELECT 'board' AS kind, cd.id::text AS id, cd.updated_at AS date, cd.title,
         NULL::text AS slug_suffix, cd.document_subtype AS subtype,
         cd.created_by = $1 AS is_owner
  FROM collaborative_documents cd
  WHERE ${docsAccessWhere('$2', '$1')}
    AND cd.document_subtype = 'boards'
    AND ${NOT_ARCHIVED_BOARD}`;

/**
 * Every chat sharepic is saved as a canvas right after the turn. The chat's own
 * row stands for it until someone opens it in the editor, which is recorded in
 * `user_item_usage`. A chat that has no row (Friend, trashed) hides nothing.
 * Slide decks are presentations, not sharepics.
 */
const SHAREPIC_ARM = `
  SELECT 'sharepic' AS kind, cd.id::text AS id,
         GREATEST(cd.updated_at, opened.last_used_at) AS date, cd.title,
         NULL::text AS slug_suffix, cd.document_subtype AS subtype,
         cd.created_by = $1 AS is_owner
  FROM collaborative_documents cd
  LEFT JOIN user_item_usage opened
    ON opened.user_id = $1 AND opened.item_type = 'canvas' AND opened.item_id = cd.id::text
  WHERE ${docsAccessWhere(`ARRAY['${CANVAS_SUBTYPE}']`, '$1')}
    AND ${NOT_VORLAGE_SNAPSHOT}
    AND NOT ${slideCanvasExists('cd')}
    AND (opened.id IS NOT NULL OR NOT EXISTS (
      SELECT 1 FROM chat_thread_canvases b
      JOIN chat_threads t ON t.id = b.thread_id AND t.deleted_at IS NULL
      WHERE b.canvas_id = cd.id AND ${listedThreadSql('t')} AND ${readsThreadSql('t', '$1')}
    ))`;

const SHAREPIC_CHAT_ARM = `
  SELECT 'chat' AS kind, t.id::text AS id, t.updated_at AS date, t.title,
         t.slug_suffix, NULL::text AS subtype, ${ownsThreadSql('t', '$1')} AS is_owner
  FROM chat_threads t
  WHERE t.deleted_at IS NULL
    AND COALESCE(t.status, 'regular') = 'regular'
    AND ${listedThreadSql('t')}
    AND ${readsThreadSql('t', '$1')}
    AND ${threadHasSharepicSql('t')}`;

const VIDEO_ARMS = `
  SELECT 'video' AS kind, sp.id::text AS id,
         COALESCE(sp.last_edited_at, sp.updated_at, sp.created_at) AS date, sp.title,
         NULL::text AS slug_suffix, 'reel' AS subtype, TRUE AS is_owner
  FROM subtitler_projects sp
  WHERE sp.user_id = $1 AND sp.deleted_at IS NULL AND sp.subtitled_video_path IS NOT NULL
  UNION ALL
  SELECT 'video', cd.id::text, cd.updated_at, cd.title, vp.slug_suffix,
         cd.document_subtype, TRUE
  FROM collaborative_documents cd
  JOIN video_projects vp ON vp.document_id = cd.id
  WHERE cd.created_by = $1 AND cd.document_subtype = '${VIDEO_SUBTYPE}'
    AND cd.is_deleted = false AND cd.deleted_at IS NULL
    AND ${EDITED_VIDEO_PROJECT}`;

/** Empty for notebooks: they are not in Postgres. */
const ARMS: Record<Exclude<RecentKind, 'chat'>, readonly string[]> = {
  doc: [DOC_ARM],
  sharepic: [SHAREPIC_ARM, SHAREPIC_CHAT_ARM],
  board: [BOARD_ARM],
  video: [VIDEO_ARMS],
  notebook: [],
};
/** Without a format the chats are left out: the client holds them already. */
const ALL_ARMS = [DOC_ARM, SHAREPIC_ARM, BOARD_ARM, VIDEO_ARMS];

interface RecentRow {
  kind: RecentKind;
  id: string;
  date: Date;
  title: string | null;
  slug_suffix: string | null;
  subtype: string | null;
  is_owner: boolean;
}

/** The position after a row: date in milliseconds, kind and id break ties. */
type Key = Pick<RecentItem, 'date' | 'kind' | 'id'>;

function parseCursor(raw: string | undefined): Key | null {
  if (!raw) return null;
  const [date, rawKind, id] = raw.split('|');
  const kind = recentKindSchema.safeParse(rawKind);
  if (!date || Number.isNaN(Date.parse(date)) || !kind.success || !id) {
    throw new BadContentRequest('Ungültiger Cursor.');
  }
  return { date: new Date(date).toISOString(), kind: kind.data, id };
}

/** Newest first; SQL orders by the same key (`COLLATE "C"` compares like JS here). */
function compareKeys(a: Key, b: Key): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  if (a.kind !== b.kind) return a.kind < b.kind ? 1 : -1;
  if (a.id !== b.id) return a.id < b.id ? 1 : -1;
  return 0;
}

function hrefOf(row: RecentRow): string {
  switch (row.kind) {
    case 'chat':
      return `/chat/${row.slug_suffix ? buildChatThreadSlug(row.title, row.slug_suffix) : row.id}`;
    case 'doc':
      return `/office/${row.id}`;
    case 'board':
      return `/boards/${row.id}`;
    case 'sharepic':
      return `/studio/canvas/${row.id}`;
    case 'video':
      return row.slug_suffix
        ? `/studio/videoeditor/${buildVideoProjectSlug(row.title ?? '', row.slug_suffix)}`
        : `/studio/video?project=${row.id}`;
    case 'notebook':
      return `/notebooks/${row.slug_suffix ? buildNotebookSlug(row.title ?? '', row.slug_suffix) : row.id}`;
  }
}

function toItem(row: RecentRow): RecentItem {
  return {
    kind: row.kind,
    id: row.id,
    title: row.title || UNTITLED[row.kind],
    date: row.date.toISOString(),
    href: hrefOf(row),
    isOwner: row.is_owner,
    subtype: row.subtype,
  };
}

async function fetchRows(
  userId: string,
  arms: readonly string[],
  cursor: Key | null,
  limit: number
): Promise<RecentItem[]> {
  if (arms.length === 0) return [];
  const params: unknown[] = [userId, OFFICE_SUBTYPES, limit];
  let after = '';
  if (cursor) {
    params.push(cursor.date, cursor.kind, cursor.id);
    after = `WHERE (date_ms, kind COLLATE "C", id COLLATE "C") < ($4::timestamptz, $5, $6)`;
  }
  const rows = (await db.query(
    `WITH entries AS (${arms.join('\n  UNION ALL\n')}),
     keyed AS (
       SELECT entries.*, date_trunc('milliseconds', date::timestamptz) AS date_ms FROM entries
       -- Not every arm uses the office subtypes; the parameter still needs a type.
       WHERE $2::text[] IS NOT NULL
     )
     SELECT kind, id, date_ms AS date, title, slug_suffix, subtype, is_owner
     FROM keyed ${after}
     ORDER BY date_ms DESC, kind COLLATE "C" DESC, id COLLATE "C" DESC
     LIMIT $3`,
    params
  )) as unknown as RecentRow[];
  return rows.map(toItem);
}

/** The user's own notebooks; opening one is recorded, so that counts as use. */
async function fetchNotebooks(userId: string, cursor: Key | null): Promise<RecentItem[]> {
  const [collections, usage] = await Promise.all([
    notebooks.getUserNotebookCollectionsLight(userId),
    getUsageMap(userId, 'notebook'),
  ]);
  return collections
    .map((c) => {
      const changed = Date.parse(c.updated_at || c.created_at || '') || 0;
      const opened = usage.get(c.id)?.lastUsedAt.getTime() ?? 0;
      return toItem({
        kind: 'notebook',
        id: c.id,
        date: new Date(Math.max(changed, opened)),
        title: c.name,
        slug_suffix: c.slug_suffix ?? null,
        subtype: null,
        is_owner: true,
      });
    })
    .filter((item) => !cursor || compareKeys(cursor, item) < 0);
}

/**
 * The sidebar's „Zuletzt": every format in one list by last use. Slim on
 * purpose (no thumbnails, no bodies): it loads on every page.
 */
export async function listRecents(userId: string, query: RecentsQuery): Promise<RecentsResponse> {
  const limit = Math.min(Number(query.limit) || DEFAULT_LIMIT, MAX_LIMIT);
  const cursor = parseCursor(query.cursor);
  const arms = query.typ ? ARMS[query.typ] : ALL_ARMS;

  let notebooksMissing = false;
  // One row past the page tells whether there is another one.
  const [rows, notebookItems] = await Promise.all([
    fetchRows(userId, arms, cursor, limit + 1),
    query.typ && query.typ !== 'notebook'
      ? []
      : fetchNotebooks(userId, cursor).catch((error: unknown) => {
          log.error('[listRecents] Notebooks left out:', error);
          notebooksMissing = true;
          return [];
        }),
  ]);

  const merged = [...rows, ...notebookItems].sort(compareKeys);
  const items = merged.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    nextCursor: merged.length > limit && last ? `${last.date}|${last.kind}|${last.id}` : null,
    notebooksMissing,
  };
}
