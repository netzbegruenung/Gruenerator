import { promisify } from 'util';
import { gzip } from 'zlib';

import { type CreationOrigin } from '@gruenerator/contracts';
import {
  copyWhiteboardDoc,
  whiteboardTexts as readWhiteboardTexts,
} from '@gruenerator/shared/boards/whiteboardDoc';
import {
  BOARD_FIELD_IDS,
  dedupeBoardEntries,
  resolveBoardStatusId,
} from '@gruenerator/shared/utils';
import * as Y from 'yjs';

import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { hocuspocusInternal } from '../collab/hocuspocusInternal.js';
import { checkEditAccess, type QueryRunner } from '../docs/CollaborativeDocumentService.js';
import { loadYjsDoc } from '../docs/yjsDocLoader.js';
import { type TxQuery } from '../groups/createInGroup.js';
import { markdownToPlainText } from '../markdown/MarkdownService.js';

import { boardTypeOfContent } from './boardType.js';

export { boardTypeOfContent };

const gzipAsync = promisify(gzip);
const log = createLogger('BoardService');

const BOARDS_SUBTYPE = 'boards';

// Well-known field IDs, shared with the web board and Hocuspocus.
export const FIELD_IDS = BOARD_FIELD_IDS;

/** Die Spalten-Id zu einem Status, genannt per Id oder Name. */
export const resolveStatusId = resolveBoardStatusId;

export const BOARD_GENERATION_PROMPT = `Du bist ein Projektmanagement-Assistent. Erstelle eine Kanban-Board-Struktur als JSON basierend auf der Beschreibung.

Antworte NUR mit einem JSON-Objekt in exakt diesem Format:
{
  "title": "Passender Board-Titel",
  "statusOptions": [
    { "id": "status-1", "name": "Spaltenname" },
    { "id": "status-2", "name": "Spaltenname" }
  ],
  "rows": [
    { "id": "row-1", "title": "Aufgabe", "status": "status-1", "description": "Kurzbeschreibung" }
  ]
}

Regeln:
- Erstelle 3-5 Status-Optionen mit sinnvollen deutschen Namen
- Erstelle 5-15 Aufgaben passend zur Beschreibung
- Verteile die Aufgaben logisch auf die Status-Optionen
- Jede Aufgabe braucht einen klaren, actionable Titel
- Beschreibungen sind optional aber hilfreich (1-2 Sätze)
- Status-IDs: status-1, status-2, etc. Aufgaben-IDs: row-1, row-2, etc.
- Kein Markdown, keine Erklärung, NUR das JSON-Objekt`;

export interface BoardGenerationResult {
  title: string;
  statusOptions: Array<{ id: string; name: string }>;
  rows: Array<{ id: string; title: string; status: string; description: string }>;
}

/**
 * Schema for the forced tool call. `statusOptions` and `rows` are required
 * because postProcessBoardStructure dereferences both — omitting statusOptions
 * used to produce a TypeError rather than a clean rejection.
 */
export const BOARD_TOOL_SCHEMA: Record<string, unknown> = {
  type: 'object',
  required: ['title', 'statusOptions', 'rows'],
  additionalProperties: true,
  properties: {
    title: { type: 'string', description: 'Board-Titel' },
    statusOptions: {
      type: 'array',
      minItems: 1,
      description: 'Die Spalten des Boards (3-5)',
      items: {
        type: 'object',
        required: ['id', 'name'],
        additionalProperties: true,
        properties: {
          id: { type: 'string', description: 'status-1, status-2, …' },
          name: { type: 'string' },
        },
      },
    },
    rows: {
      type: 'array',
      description: 'Die Aufgabenkarten (5-15)',
      items: {
        type: 'object',
        required: ['id', 'title', 'status'],
        additionalProperties: true,
        properties: {
          id: { type: 'string', description: 'row-1, row-2, …' },
          title: { type: 'string' },
          status: { type: 'string', description: 'id einer statusOption' },
          description: { type: 'string' },
        },
      },
    },
  },
};

export interface FieldDef {
  id: string;
  name: string;
  type: string;
  typeOptions: Record<string, unknown>;
  order: number;
}

export interface RowDef {
  id: string;
  cells: Record<string, unknown>;
  createdBy: string;
  createdAt: string;
  /** Archived in the web board or via `archive_card`; hidden from every reader. */
  archivedAt?: string;
}

interface ViewDef {
  id: string;
  name: string;
  layout: string;
  groupByFieldId?: string;
  filters: unknown[];
  sorts: unknown[];
  fieldSettings: Array<{ fieldId: string; visible: boolean }>;
}

export interface BoardState {
  id: string;
  title: string;
  boardType?: string;
  fields: FieldDef[];
  rows: RowDef[];
  views: ViewDef[];
  whiteboardTexts?: string[];
}

const STATUS_COLORS = ['#8da4bf', '#c4b08b', '#7c9885', '#c9a0a0', '#b4a0c9'];

/**
 * Load Yjs document from PostgreSQL (snapshots + incremental updates).
 */
export async function loadBoardYjsDoc(boardId: string): Promise<Y.Doc | null> {
  return loadYjsDoc(boardId);
}

/**
 * Load board state for AI context injection.
 */
export interface BoardListItem {
  id: string;
  title: string;
  updated_at: string;
  content: string | null;
  /** The caller created it (not merely shared with them). */
  is_own: boolean;
}

/**
 * List the caller's own boards (owned / directly-shared / group-shared), newest
 * first — the lean projection a chat tool needs. Same access predicate as the
 * `listBoards` contract handler; `content` carries the denormalized preview for
 * an optional snippet.
 */
/**
 * Die Boards, die die Person sehen darf, zuletzt bearbeitete zuerst. Mit
 * `groupId` nur die, die in dieses Projekt geteilt sind (Projekt-Chat).
 */
export async function listUserBoards(
  userId: string,
  limit: number,
  groupId: string | null = null
): Promise<BoardListItem[]> {
  const db = getPostgresInstance();
  const result = await db.query(
    `SELECT cd.id, cd.title, cd.updated_at, cd.content, (cd.created_by = $2) IS TRUE AS is_own
     FROM collaborative_documents cd
     WHERE cd.document_subtype = $1
       AND cd.is_deleted = false
       AND (
         cd.created_by = $2
         OR cd.permissions ? $2::text
         OR cd.id IN (
           SELECT gcs.content_id::uuid
           FROM group_content_shares gcs
           INNER JOIN group_memberships gm ON gm.group_id = gcs.group_id AND gm.user_id = $2 AND gm.is_active = TRUE
           INNER JOIN groups lg ON lg.id = gm.group_id AND lg.deleted_at IS NULL
           WHERE gcs.content_type = 'collaborative_documents'
         )
       )
       AND (
         $4::uuid IS NULL
         OR cd.id::text IN (
           SELECT pgcs.content_id FROM group_content_shares pgcs
           WHERE pgcs.group_id = $4::uuid AND pgcs.content_type = 'collaborative_documents'
         )
       )
     ORDER BY cd.updated_at DESC
     LIMIT $3`,
    [BOARDS_SUBTYPE, userId, limit, groupId]
  );
  return result as unknown as BoardListItem[];
}

/** Rename a board, for whoever may edit it (owner, editor, project with write access). */
export async function renameBoard(
  boardId: string,
  userId: string,
  title: string
): Promise<'ok' | 'not_found' | 'forbidden'> {
  const db = getPostgresInstance();
  const runQuery: QueryRunner = <T>(sql: string, params?: unknown[]) =>
    db.query(sql, params) as Promise<T[]>;
  const access = await checkEditAccess(runQuery, boardId, userId, [BOARDS_SUBTYPE]);
  if (access.status !== 'ok') return access.status;
  await db.query(
    'UPDATE collaborative_documents SET title = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
    [title, boardId]
  );
  return 'ok';
}

/**
 * The board's columns, cards and views as the reader may see them, or null without access.
 *
 * Reads the STORED state by default, which lags a board open in a browser by the store
 * debounce. `live: true` reads the live doc through Hocuspocus instead — for a single
 * board a chat tool checks right before writing (#6679: a card added a moment ago was
 * "unknown"). Not for lists over many boards. When Hocuspocus does not answer, the
 * stored state is the answer: every write is checked against the live doc anyway.
 */
export async function loadBoardState(
  boardId: string,
  userId: string,
  { live = false }: { live?: boolean } = {}
): Promise<BoardState | null> {
  const db = getPostgresInstance();

  const boardResult = await db.query(
    `SELECT title, content FROM collaborative_documents
     WHERE id = $1::uuid AND document_subtype = $2 AND is_deleted = false
     AND (created_by = $3::uuid OR permissions ? $3::text
          OR id::text IN (SELECT gcs.content_id FROM group_content_shares gcs
                    INNER JOIN group_memberships gm ON gm.group_id = gcs.group_id AND gm.user_id = $3::uuid AND gm.is_active = TRUE
                    INNER JOIN groups lg ON lg.id = gm.group_id AND lg.deleted_at IS NULL
                    WHERE gcs.content_type = 'collaborative_documents'))`,
    [boardId, BOARDS_SUBTYPE, userId]
  );

  if (boardResult.length === 0) return null;

  const title = boardResult[0].title as string;
  const boardType = boardTypeOfContent(boardResult[0].content);

  if (boardType === 'whiteboard') {
    const ydoc = await loadBoardYjsDoc(boardId);
    const whiteboardTexts = ydoc ? readWhiteboardTexts(ydoc, null) : [];
    return { id: boardId, title, boardType, fields: [], rows: [], views: [], whiteboardTexts };
  }

  if (live) {
    const liveState = await readLiveBoardDoc(boardId);
    if (liveState) return { id: boardId, title, boardType, ...liveState };
  }

  const ydoc = await loadBoardYjsDoc(boardId);
  if (!ydoc) {
    return { id: boardId, title, boardType, fields: [], rows: [], views: [] };
  }

  try {
    return {
      id: boardId,
      title,
      boardType,
      // One entry per id: a concurrent replace of the same row leaves two (#6681).
      fields: dedupeBoardEntries(ydoc.getArray('fields').toJSON() as FieldDef[]),
      rows: dedupeBoardEntries(ydoc.getArray('rows').toJSON() as RowDef[]),
      views: ydoc.getArray('views').toJSON() as ViewDef[],
    };
  } finally {
    ydoc.destroy();
  }
}

/** Hocuspocus `GET /internal/board/:id/state` (already deduplicated), or null when it does not answer. */
async function readLiveBoardDoc(
  boardId: string
): Promise<Pick<BoardState, 'fields' | 'rows' | 'views'> | null> {
  try {
    const answer = (await hocuspocusInternal(
      'GET',
      `/internal/board/${encodeURIComponent(boardId)}/state`
    )) as { fields?: unknown; rows?: unknown; views?: unknown };
    if (!Array.isArray(answer.fields) || !Array.isArray(answer.rows)) return null;
    return {
      fields: answer.fields as FieldDef[],
      rows: answer.rows as RowDef[],
      views: (Array.isArray(answer.views) ? answer.views : []) as ViewDef[],
    };
  } catch (err) {
    log.warn(
      `live board state for ${boardId} unavailable, using the stored state: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
    return null;
  }
}

/**
 * Format a board state as structured text for AI context injection.
 */
export function formatBoardAsContext(board: BoardState): string {
  if (board.boardType === 'whiteboard') {
    let text = `## Whiteboard: ${board.title}\n`;
    if (board.whiteboardTexts?.length) {
      text += '\nTextelemente:\n';
      for (const t of board.whiteboardTexts) text += `- ${t}\n`;
    } else {
      text += '(Keine Textelemente auf dem Whiteboard)\n';
    }
    return text;
  }

  let text = `## Board: ${board.title}\n`;

  const statusField = board.fields.find((f) => f.id === FIELD_IDS.STATUS);
  const statusOptions = (statusField?.typeOptions.options ?? []) as Array<{
    id: string;
    name: string;
  }>;

  for (const opt of statusOptions) {
    const groupRows = board.rows.filter((r) => r.cells[FIELD_IDS.STATUS] === opt.id);
    text += `\n### ${opt.name} (${groupRows.length} Aufgaben)\n`;
    for (const row of groupRows) {
      const title = (row.cells[FIELD_IDS.TITLE] as string) || '(kein Titel)';
      const desc = row.cells[FIELD_IDS.DESCRIPTION] as string;
      const due = row.cells[FIELD_IDS.DUE_DATE] as string;
      text += `- ${title}`;
      if (desc) text += ` — ${desc}`;
      if (due) text += ` (Fällig: ${due})`;
      try {
        const docs = JSON.parse((row.cells[FIELD_IDS.LINKED_DOCS] as string) || '[]') as Array<{
          title: string;
        }>;
        if (docs.length) text += ` {Dokumente: ${docs.map((d) => d.title).join(', ')}}`;
      } catch {
        /* ignore parse errors */
      }
      text += '\n';
    }
    if (groupRows.length === 0) text += '- (keine Aufgaben)\n';
  }

  return text;
}

interface SelectOption {
  id: string;
  name: string;
  color?: string;
}

/** Collapse markdown/whitespace and truncate to a single-line preview snippet. */
function toSnippet(raw: unknown, max = 160): string | null {
  if (typeof raw !== 'string' || !raw) return null;
  const clean = markdownToPlainText(raw).replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  return clean.length > max ? `${clean.slice(0, max).trimEnd()}…` : clean;
}

/** Resolve assignee names from the assignee cell (a JSON-encoded array, mirrors frontend parseAssignees). */
function parseAssigneeNames(raw: unknown): string[] {
  if (typeof raw !== 'string' || raw === '') return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [raw]; // bare display name
  }
  const items = Array.isArray(parsed) ? parsed : [parsed];
  return items
    .filter((a): a is { name: string } => !!a && typeof a === 'object' && 'name' in a)
    .map((a) => String(a.name))
    .filter(Boolean);
}

/** Resolve multiSelect option IDs (labels cell) to their display names. */
function resolveOptionNames(raw: unknown, options: SelectOption[]): string[] {
  const ids = Array.isArray(raw) ? raw : typeof raw === 'string' && raw ? [raw] : [];
  return ids.map((id) => options.find((o) => o.id === id)?.name).filter((n): n is string => !!n);
}

export interface CardSnapshot {
  cardTitle: string | null;
  descriptionSnippet: string | null;
  statusLabel: string | null;
  statusColor: string | null;
  dueDate: string | null;
  assigneeNames: string[];
  labelNames: string[];
}

/**
 * Resolve one row's display-ready snapshot from ALREADY-LOADED board state
 * (fields + row) — no Yjs load. Callers that already hold a `BoardState`
 * (`loadBoardState`) MUST use this instead of `getCardSnapshot` per card, which
 * reloads the whole doc every call (an N+1 that leaks Y.Docs and times out on
 * boards with many cards).
 */
export function resolveCardDisplay(fields: FieldDef[], row: RowDef): CardSnapshot {
  // typeOptions/options may be absent or non-array on legacy/whiteboard-converted
  // fields — guard so a malformed field degrades gracefully instead of throwing.
  const statusField = fields.find((f) => f.id === FIELD_IDS.STATUS);
  const statusOptions: SelectOption[] = Array.isArray(statusField?.typeOptions?.options)
    ? (statusField?.typeOptions?.options as SelectOption[])
    : [];
  const labelField = fields.find((f) => f.id === FIELD_IDS.LABELS);
  const labelOptions: SelectOption[] = Array.isArray(labelField?.typeOptions?.options)
    ? (labelField?.typeOptions?.options as SelectOption[])
    : [];

  const statusOption = statusOptions.find((o) => o.id === row.cells[FIELD_IDS.STATUS]);
  const due = row.cells[FIELD_IDS.DUE_DATE];

  return {
    cardTitle: (row.cells[FIELD_IDS.TITLE] as string) || null,
    descriptionSnippet: toSnippet(row.cells[FIELD_IDS.DESCRIPTION]),
    statusLabel: statusOption?.name ?? null,
    statusColor: statusOption?.color ?? null,
    dueDate: typeof due === 'string' && due ? due : null,
    assigneeNames: parseAssigneeNames(row.cells[FIELD_IDS.ASSIGNEE]),
    labelNames: resolveOptionNames(row.cells[FIELD_IDS.LABELS], labelOptions),
  };
}

/**
 * Read a single card's display-ready content straight from the board's Yjs doc,
 * for enriching notification emails. Resolves select-option IDs (status/labels)
 * to their names via the field schema. Returns null if the board or card is gone.
 */
export async function getCardSnapshot(
  boardId: string,
  cardId: string
): Promise<CardSnapshot | null> {
  const ydoc = await loadBoardYjsDoc(boardId);
  if (!ydoc) return null;

  const fields = ydoc.getArray('fields').toJSON() as FieldDef[];
  const rows = ydoc.getArray('rows').toJSON() as RowDef[];
  const row = rows.find((r) => r.id === cardId);
  if (!row) {
    ydoc.destroy();
    return null;
  }

  const snapshot = resolveCardDisplay(fields, row);
  ydoc.destroy();
  return snapshot;
}

/**
 * Resolve the status/column id for agent-created cards: the source card's own
 * column, else the board's first status option, else '' (uncategorised). Loads
 * the board doc once and destroys it.
 */
export async function resolveNewCardColumn(boardId: string, sourceCardId: string): Promise<string> {
  const ydoc = await loadBoardYjsDoc(boardId);
  if (!ydoc) return '';
  try {
    const fields = ydoc.getArray('fields').toJSON() as FieldDef[];
    const rows = ydoc.getArray('rows').toJSON() as RowDef[];
    const sourceStatus = rows.find((r) => r.id === sourceCardId)?.cells?.[FIELD_IDS.STATUS];
    if (typeof sourceStatus === 'string' && sourceStatus) return sourceStatus;

    const statusField = fields.find((f) => f.id === FIELD_IDS.STATUS);
    const options = Array.isArray(statusField?.typeOptions?.options)
      ? (statusField?.typeOptions?.options as Array<{ id?: unknown }>)
      : [];
    const firstId = options[0]?.id;
    return typeof firstId === 'string' ? firstId : '';
  } finally {
    ydoc.destroy();
  }
}

/**
 * Build the notification `metadata` payload that the rich board email template reads.
 * Fetches the card snapshot once per event; omits empty fields so an unavailable
 * snapshot (deleted card, whiteboard) degrades to the generic email cleanly.
 */
export async function buildCardEmailMetadata(
  boardId: string,
  cardId: string,
  boardTitle: string | null
): Promise<Record<string, unknown>> {
  const snap = await getCardSnapshot(boardId, cardId).catch(() => null);
  return {
    boardId,
    cardId,
    ...(boardTitle ? { boardTitle } : {}),
    ...(snap?.cardTitle ? { cardTitle: snap.cardTitle } : {}),
    ...(snap?.descriptionSnippet ? { descriptionSnippet: snap.descriptionSnippet } : {}),
    ...(snap?.statusLabel ? { statusLabel: snap.statusLabel } : {}),
    ...(snap?.statusColor ? { statusColor: snap.statusColor } : {}),
    ...(snap?.dueDate ? { dueDate: snap.dueDate } : {}),
    ...(snap && snap.assigneeNames.length ? { assigneeNames: snap.assigneeNames } : {}),
    ...(snap && snap.labelNames.length ? { labelNames: snap.labelNames } : {}),
  };
}

/**
 * Parse AI-generated board structure from JSON response.
 */
export function parseBoardStructure(content: string): BoardGenerationResult | null {
  try {
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    const result = JSON.parse(jsonMatch?.[0] || content) as Partial<BoardGenerationResult>;
    // Validate the fields postProcessBoardStructure dereferences. Without this a
    // model that omits `statusOptions` produced a TypeError deep in
    // post-processing instead of a clean "no parseable structure" — the caller
    // then treated a crash as a generation failure and fell through.
    if (!result || typeof result !== 'object') return null;
    if (!Array.isArray(result.statusOptions) || result.statusOptions.length === 0) return null;
    if (!Array.isArray(result.rows)) return null;
    if (
      !result.statusOptions.every(
        (o) => o && typeof o.id === 'string' && typeof o.name === 'string'
      )
    )
      return null;
    return {
      title: typeof result.title === 'string' ? result.title : 'Neues Board',
      statusOptions: result.statusOptions,
      rows: result.rows.filter((r) => r && typeof r.id === 'string' && typeof r.title === 'string'),
    };
  } catch {
    return null;
  }
}

/**
 * Convert AI generation result to the field/row/view structure the frontend expects.
 */
export function postProcessBoardStructure(
  structure: BoardGenerationResult,
  userId: string
): { fields: FieldDef[]; rows: RowDef[]; views: ViewDef[] } {
  const statusOptions = structure.statusOptions.map((opt, i) => ({
    id: opt.id,
    name: opt.name,
    color: STATUS_COLORS[i % STATUS_COLORS.length],
  }));

  const fields: FieldDef[] = [
    { id: FIELD_IDS.TITLE, name: 'Titel', type: 'text', typeOptions: {}, order: 0 },
    {
      id: FIELD_IDS.STATUS,
      name: 'Status',
      type: 'singleSelect',
      typeOptions: { options: statusOptions },
      order: 1,
    },
    { id: FIELD_IDS.DESCRIPTION, name: 'Beschreibung', type: 'text', typeOptions: {}, order: 2 },
    { id: FIELD_IDS.DUE_DATE, name: 'Fällig', type: 'date', typeOptions: {}, order: 3 },
    {
      id: FIELD_IDS.LABELS,
      name: 'Labels',
      type: 'multiSelect',
      typeOptions: { options: [] },
      order: 4,
    },
    { id: FIELD_IDS.ASSIGNEE, name: 'Zuständig', type: 'text', typeOptions: {}, order: 5 },
    { id: FIELD_IDS.LINKED_DOCS, name: 'Dokumente', type: 'text', typeOptions: {}, order: 6 },
  ];

  const now = new Date().toISOString();
  const rows: RowDef[] = structure.rows.map((r) => ({
    id: r.id,
    cells: {
      [FIELD_IDS.TITLE]: r.title,
      [FIELD_IDS.STATUS]: r.status,
      [FIELD_IDS.DESCRIPTION]: r.description || '',
      [FIELD_IDS.DUE_DATE]: null,
      [FIELD_IDS.LABELS]: [],
      [FIELD_IDS.ASSIGNEE]: '',
      [FIELD_IDS.LINKED_DOCS]: '[]',
    },
    createdBy: userId,
    createdAt: now,
  }));

  const views: ViewDef[] = [
    {
      id: 'view-kanban-default',
      name: 'Kanban',
      layout: 'kanban',
      groupByFieldId: FIELD_IDS.STATUS,
      filters: [],
      sorts: [],
      fieldSettings: fields.map((f) => ({ fieldId: f.id, visible: true })),
    },
  ];

  return { fields, rows, views };
}

/**
 * Create a board document in the database.
 */
export async function createBoardDocument(
  title: string,
  userId: string,
  {
    boardType,
    query = (text, params) => getPostgresInstance().query(text, params),
    createdVia = 'ui',
  }: {
    boardType?: 'kanban' | 'whiteboard' | undefined;
    /** Eine offene Transaktion (`createInGroup`); ohne sie der Pool. */
    query?: TxQuery;
    createdVia?: CreationOrigin;
  } = {}
): Promise<{ id: string; title: string }> {
  const content = boardType ? JSON.stringify({ board_type: boardType }) : null;
  const result = await query(
    `INSERT INTO collaborative_documents
      (title, created_by, last_edited_by, document_subtype, permissions, is_public, content, created_via)
     VALUES ($1, $2, $2, $3, $4, false, $5::jsonb, $6)
     RETURNING id, title`,
    [
      title,
      userId,
      BOARDS_SUBTYPE,
      JSON.stringify({ [userId]: { level: 'owner', granted_at: new Date().toISOString() } }),
      content,
      createdVia,
    ]
  );
  return { id: result[0].id as string, title: result[0].title as string };
}

/**
 * Removes a board row created moments ago whose follow-up work failed (a duplicate whose Yjs
 * copy threw), so no empty orphan stays in the library. Hard delete is right here: the row was
 * never listed or shared and has no Yjs state, so there is nothing to restore.
 */
export async function removeNewBoardDocument(boardId: string): Promise<void> {
  await getPostgresInstance().query(
    'DELETE FROM collaborative_documents WHERE id = $1 AND deleted_at IS NULL AND is_deleted = false',
    [boardId]
  );
}

/**
 * Copies a whiteboard's ggraphic document (see `copyWhiteboardDoc`) to `targetId`. Nothing to
 * copy when the source was never opened: the editor seeds the new whiteboard after first sync.
 */
export async function duplicateWhiteboardDoc(sourceId: string, targetId: string): Promise<void> {
  const source = await loadBoardYjsDoc(sourceId);
  if (!source) return;
  const copy = copyWhiteboardDoc(source);
  try {
    await writeBoardYjsState(targetId, copy);
    log.info(`Duplicated whiteboard ${sourceId} to ${targetId}`);
  } finally {
    source.destroy();
    copy.destroy();
  }
}

/**
 * Seeds a board created moments ago with its generated fields, cards and views, in the
 * shape `useBoardState` writes (plain JSON entries in `fields`/`rows`/`views`). Without
 * it only a web client that opens the board with the structure in its router state
 * fills it; every other caller (MCP, the app) got the default cards instead.
 */
export async function seedNewBoardStructure(
  boardId: string,
  structure: { fields: FieldDef[]; rows: RowDef[]; views: ViewDef[] }
): Promise<void> {
  const doc = new Y.Doc();
  try {
    doc.transact(() => {
      doc.getArray<FieldDef>('fields').push(structure.fields);
      doc.getArray<RowDef>('rows').push(structure.rows);
      doc.getArray<ViewDef>('views').push(structure.views);
    });
    await writeBoardYjsState(boardId, doc);
  } finally {
    doc.destroy();
  }
}

/**
 * Writes a gzipped full-state row in `yjs_document_updates`. Only for a board nobody
 * has open yet (a fresh duplicate): an open board's next store would overwrite it —
 * card writes go through `boardLiveWrites`.
 */
async function writeBoardYjsState(boardId: string, doc: Y.Doc): Promise<void> {
  const compressed = await gzipAsync(Buffer.from(Y.encodeStateAsUpdate(doc)));
  await getPostgresInstance().query(
    `INSERT INTO yjs_document_updates (document_id, update_data, created_at)
     VALUES ($1, $2, CURRENT_TIMESTAMP)
     ON CONFLICT (document_id) DO UPDATE
       SET update_data = EXCLUDED.update_data, created_at = EXCLUDED.created_at`,
    [boardId, compressed]
  );
}
