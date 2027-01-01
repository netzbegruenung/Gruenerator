import {
  type OfficeFilter,
  type OfficeItem,
  type OfficeQuery,
  type OfficeResponse,
} from '@gruenerator/contracts';

import { type CollaborativeDocument } from '../../database/schema/collaborative.js';
import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { NOT_VORLAGE_SNAPSHOT, slideCanvasExists } from '../../services/canvas/canvasRepository.js';
import {
  DOC_EXCERPT_CHARS,
  OFFICE_SUBTYPES,
  docsAccessWhere,
} from '../../services/docs/constants.js';
import { likeContainsPattern } from '../../utils/sqlLike.js';

const db = getPostgresInstance();
// Canvas-Folien (`slide-16-9`) gehören in die Bibliothek; Sharepics (andere Formate) nicht.
const SLIDE_CANVAS = `(cd.document_subtype = 'canvas' AND ${slideCanvasExists('cd')} AND ${NOT_VORLAGE_SNAPSHOT})`;
const TYPE_WHERE: Record<OfficeFilter, string> = {
  all: `(cd.document_subtype <> 'canvas' OR ${SLIDE_CANVAS})`,
  doc: `cd.document_subtype NOT IN ('boards', 'sheets', 'tabelle', 'presentations', 'canvas')`,
  sheet: `cd.document_subtype IN ('sheets', 'tabelle')`,
  pres: `(cd.document_subtype = 'presentations' OR ${SLIDE_CANVAS})`,
  board: `cd.document_subtype = 'boards'`,
};

/** Filter and count the whole accessible library before paging, as in the Mediathek. */
export async function listOffice(userId: string, query: OfficeQuery): Promise<OfficeResponse> {
  const limit = Math.min(Number(query.limit) || 50, 100);
  const offset = Math.min(Number(query.offset) || 0, Number.MAX_SAFE_INTEGER);
  const direction = query.sort === 'oldest' ? 'ASC' : 'DESC';
  const params: unknown[] = [userId, [...OFFICE_SUBTYPES, 'canvas']];
  const search = query.search?.trim();
  let searchWhere = 'TRUE';
  if (search) {
    params.push(likeContainsPattern(search));
    searchWhere = `(cd.title ILIKE $3 OR cd.content ILIKE $3)`;
  }
  params.push(limit, offset);

  // The counted CTE carries no document bodies. Only this page gets excerpts.
  const rows = (await db.query(
    `WITH filtered AS (
       SELECT cd.id, cd.updated_at
       FROM collaborative_documents cd
       WHERE ${docsAccessWhere('$2', '$1')}
         AND ${TYPE_WHERE[query.typ ?? 'all']} AND ${searchWhere}
         AND ${NOT_ARCHIVED_BOARD}
     )
     SELECT (SELECT COUNT(*) FROM filtered) AS total,
            ${officeCardColumns('$1')}
     FROM (SELECT 1) AS one
     LEFT JOIN LATERAL (
       SELECT id, updated_at FROM filtered ORDER BY updated_at ${direction}, id ${direction}
       LIMIT $${params.length - 1} OFFSET $${params.length}
     ) AS page ON TRUE
     LEFT JOIN collaborative_documents cd ON cd.id = page.id
     LEFT JOIN profiles p ON p.id = cd.created_by
     ORDER BY page.updated_at ${direction}, page.id ${direction}`,
    params
  )) as Array<OfficeCardRow & { total: string }>;
  const total = Number(rows[0]?.total ?? 0);
  const items = rows.flatMap(toOfficeItem);
  return { items, total, limit, offset, hasMore: offset + items.length < total };
}

/**
 * The cards of these documents and boards, for the Workplace's Mediathek page.
 * Same access rule as the library: an id the user may not open drops out.
 */
export async function fetchOfficeByIds(userId: string, ids: string[]): Promise<OfficeItem[]> {
  if (ids.length === 0) return [];
  const rows = (await db.query(
    `SELECT ${officeCardColumns('$1')}
     FROM collaborative_documents cd
     LEFT JOIN profiles p ON p.id = cd.created_by
     WHERE ${docsAccessWhere('$3', '$1')} AND cd.id::text = ANY($2::text[])`,
    [userId, ids, [...OFFICE_SUBTYPES, 'canvas']]
  )) as OfficeCardRow[];
  return rows.flatMap(toOfficeItem);
}

type OfficeCardRow = {
  [Key in 'id' | 'title' | 'updated_at' | 'document_subtype' | 'content']:
    CollaborativeDocument[Key] | null;
} & {
  creator_name: string | null;
  access_type: OfficeItem['access_type'];
  group_shares: OfficeItem['group_shares'];
};

/** Board metadata is stored as text; avoid a JSON cast on legacy prose rows. */
export const NOT_ARCHIVED_BOARD = `(cd.document_subtype <> 'boards' OR COALESCE(cd.content, '') !~ '"is_archived"\\s*:\\s*true')`;

/** The card projection of `cd` (with `p` the creator's profile) for the user in `userParam`. */
function officeCardColumns(userParam: string): string {
  return `cd.id, cd.title, cd.updated_at, cd.document_subtype,
            CASE WHEN cd.document_subtype = 'boards' THEN cd.content
                 ELSE LEFT(cd.content, ${DOC_EXCERPT_CHARS}) END AS content,
            p.display_name AS creator_name,
            CASE WHEN cd.created_by = ${userParam} THEN 'owner'
                 WHEN cd.permissions ? ${userParam}::text THEN 'direct' ELSE 'group' END AS access_type,
            COALESCE((SELECT json_agg(json_build_object('group_id', g.id, 'group_name', g.name))
              FROM group_content_shares gcs
              INNER JOIN group_memberships gm ON gm.group_id = gcs.group_id
                AND gm.user_id = ${userParam} AND gm.is_active = TRUE
              INNER JOIN groups g ON g.id = gcs.group_id AND g.deleted_at IS NULL
              WHERE gcs.content_type = 'collaborative_documents' AND gcs.content_id = cd.id::text
                AND (gcs.permissions->>'read')::boolean IS NOT FALSE), '[]'::json) AS group_shares`;
}

function toOfficeItem(row: OfficeCardRow): OfficeItem[] {
  if (!row.id) return [];
  return [
    {
      id: row.id,
      title: row.title ?? 'Ohne Titel',
      updated_at:
        row.updated_at instanceof Date ? row.updated_at.toISOString() : (row.updated_at ?? ''),
      document_subtype: row.document_subtype ?? 'blank',
      content: row.content ?? '',
      creator_name: row.creator_name ?? '',
      access_type: row.access_type,
      group_shares: row.group_shares,
    },
  ];
}
