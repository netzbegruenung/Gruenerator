/**
 * Sheet generation service (Univer spreadsheets, subtype 'sheets').
 *
 * Chat-side lifecycle of a sheet: generate a structured sheet from a prompt
 * (create_sheet intent / sheet-erstellen forced tool), create the
 * collaborative_documents row, and seed the Y.Doc so the editor's collab
 * bridge finds a workbook snapshot on first open. Also the server-side
 * reader that renders a sheet's current state as markdown for @mention
 * context injection.
 *
 * Mirrors boards/BoardService.ts (generation prompt + parse + create + load
 * + format) and docs/seedYjsState.ts (gzipped Y.Doc into
 * collaborative_documents_init).
 */

import { promisify } from 'util';
import { gunzip, gzip } from 'zlib';

// The Y.Doc schema + pure formatting helpers come from @gruenerator/contracts
// (Univer-free), so the seed/reader here and the editor in @gruenerator/sheets
// share one source of truth without pulling Univer into the API image.
import {
  SHEET_META_KEYS,
  SHEET_SCHEMA_VERSION,
  SHEET_YDOC_KEYS,
  columnLabel,
  escapeMarkdownCell,
  isSheetMutationEntry,
  uncoveredEntries,
  type CreationOrigin,
  type PendingSheetOps,
  type SnapshotVector,
} from '@gruenerator/contracts';
import * as Y from 'yjs';

import { CURRENT_PRODUCT } from '../../config/product.js';
import { collaborative_documents_init } from '../../database/schema/collaborative.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { createLogger } from '../../utils/logger.js';

const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);
const log = createLogger('SheetGeneration');

const SHEETS_SUBTYPE = 'sheets';

export const SHEET_GENERATION_PROMPT = `Du bist ein Tabellen-Assistent ${CURRENT_PRODUCT.partyMembership ? 'für die Grünen' : 'für Vereine, Verbände und gemeinnützige Organisationen'}. Erstelle eine vollständige Tabelle (Spreadsheet) basierend auf der Beschreibung.

Antworte NUR mit einem JSON-Objekt in exakt diesem Format:
{
  "title": "Passender Tabellentitel",
  "sheets": [
    {
      "name": "Übersicht",
      "columns": ["Posten", "Plan", "Ist", "Differenz"],
      "rows": [
        ["Miete", 1200, 1180, "=C2-B2"],
        ["Material", 300, 250, "=C3-B3"]
      ]
    }
  ]
}

Regeln:
- Maximal 3 sheets, maximal 30 rows pro sheet
- columns ist die Kopfzeile (Zeile 1); rows beginnen ab Zeile 2
- Zahlen als JSON-Zahlen (1234.5), NIEMALS als Strings mit Einheit
- Formeln als Strings, die mit "=" beginnen, mit A1-Bezügen (englische Funktionsnamen: SUM, AVERAGE, IF). Zeile 1 ist die Kopfzeile — Datenzeile n liegt in Tabellenzeile n+1
- Erstelle realistische, vollständige Platzhalterinhalte (Musterstadt, Maxi Mustermensch, etc.)
- Wo sinnvoll, ergänze eine Summenzeile mit Formeln
- Schreibe auf Deutsch mit geschlechtergerechter Sprache (Genderstern *)`;

export interface SheetStructure {
  title: string;
  sheets: Array<{
    name: string;
    columns: string[];
    rows: Array<Array<string | number | boolean | null>>;
  }>;
}

/**
 * Schema for the forced tool call. Loose on purpose: `parseSheetStructure`
 * remains the gate, and it NORMALIZES (casts, caps, drops malformed rows)
 * instead of rejecting — a strict wire schema would turn repairable output into
 * a hard failure. What this buys is completeness: the model stops omitting
 * `columns` or nesting rows wrongly, so fewer half-tables reach the parser.
 */
export const SHEET_TOOL_SCHEMA: Record<string, unknown> = {
  type: 'object',
  required: ['title', 'sheets'],
  additionalProperties: true,
  properties: {
    title: { type: 'string', description: 'Titel der Tabelle' },
    sheets: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        required: ['name', 'columns', 'rows'],
        additionalProperties: true,
        properties: {
          name: { type: 'string', description: 'Name des Tabellenblatts' },
          columns: {
            type: 'array',
            minItems: 1,
            items: { type: 'string' },
            description: 'Spaltenüberschriften (Zeile 1)',
          },
          rows: {
            type: 'array',
            description: 'Datenzeilen; je Zeile ein Array in Spaltenreihenfolge',
            items: { type: 'array', items: {} },
          },
        },
      },
    },
  },
};

/** Parse the model's JSON (with a fenced-block fallback, like boards/docs). */
export function parseSheetStructure(content: string): SheetStructure | null {
  const tryParse = (raw: string): SheetStructure | null => {
    try {
      const parsed = JSON.parse(raw) as SheetStructure;
      if (!parsed || typeof parsed.title !== 'string' || !Array.isArray(parsed.sheets)) return null;
      const sheets = parsed.sheets
        .filter((s) => s && typeof s.name === 'string' && Array.isArray(s.columns))
        .slice(0, 3)
        .map((s) => ({
          name: s.name,
          columns: s.columns.map(String).slice(0, 30),
          rows: (Array.isArray(s.rows) ? s.rows : [])
            .slice(0, 60)
            .map((r) => (Array.isArray(r) ? r.slice(0, 30) : [])),
        }));
      if (sheets.length === 0) return null;
      return { title: parsed.title, sheets };
    } catch {
      return null;
    }
  };

  const direct = tryParse(content.trim());
  if (direct) return direct;
  const match = content.match(/\{[\s\S]*\}/);
  return match ? tryParse(match[0]) : null;
}

interface CellData {
  v?: string | number | boolean;
  f?: string;
}

/**
 * Build a minimal Univer IWorkbookData-shaped snapshot. Plain JSON — the
 * editor's `createWorkbook` normalizes missing fields; the workbook id MUST
 * be the document id (all collab clients share one unitId).
 */
export function buildWorkbookSnapshot(documentId: string, structure: SheetStructure): object {
  const sheets: Record<string, object> = {};
  const sheetOrder: string[] = [];

  structure.sheets.forEach((sheet, index) => {
    const sheetId = `sheet-${index + 1}`;
    sheetOrder.push(sheetId);

    const cellData: Record<number, Record<number, CellData>> = { 0: {} };
    sheet.columns.forEach((col, c) => {
      cellData[0][c] = { v: col };
    });
    sheet.rows.forEach((row, r) => {
      const rowIdx = r + 1;
      cellData[rowIdx] = {};
      row.forEach((value, c) => {
        if (value === null || value === undefined) return;
        if (typeof value === 'string' && value.startsWith('=')) {
          cellData[rowIdx][c] = { f: value };
        } else {
          cellData[rowIdx][c] = { v: value };
        }
      });
    });

    sheets[sheetId] = {
      id: sheetId,
      name: sheet.name,
      rowCount: Math.max(100, sheet.rows.length + 20),
      columnCount: Math.max(26, sheet.columns.length + 5),
      cellData,
    };
  });

  return {
    id: documentId,
    name: structure.title,
    sheetOrder,
    sheets,
  };
}

/**
 * Create the collaborative_documents row and seed the Y.Doc (gzipped into
 * collaborative_documents_init) so the first editor open finds the workbook
 * snapshot in sheetMeta instead of seeding a blank sheet.
 */
export async function createSheetDocument(
  structure: SheetStructure,
  userId: string,
  createdVia: CreationOrigin
): Promise<{ id: string; title: string }> {
  const db = getPostgresInstance();
  const result = await db.query(
    `INSERT INTO collaborative_documents
      (title, created_by, last_edited_by, document_subtype, permissions, is_public, created_via)
     VALUES ($1, $2, $2, $3, $4, false, $5)
     RETURNING id, title`,
    [
      structure.title,
      userId,
      SHEETS_SUBTYPE,
      JSON.stringify({ [userId]: { level: 'owner', granted_at: new Date().toISOString() } }),
      createdVia,
    ]
  );
  const id = result[0].id as string;
  const title = result[0].title as string;

  try {
    const ydoc = new Y.Doc();
    const meta = ydoc.getMap<unknown>(SHEET_YDOC_KEYS.meta);
    ydoc.transact(() => {
      meta.set(SHEET_META_KEYS.snapshot, JSON.stringify(buildWorkbookSnapshot(id, structure)));
      // Empty vector: the snapshot IS the content and there are no log entries.
      meta.set(SHEET_META_KEYS.snapshotVector, {});
      meta.set(SHEET_META_KEYS.seeded, true);
      meta.set(SHEET_META_KEYS.schemaVersion, SHEET_SCHEMA_VERSION);
    });
    const compressed = await gzipAsync(Y.encodeStateAsUpdate(ydoc));
    await getDrizzleInstance()
      .insert(collaborative_documents_init)
      .values({ document_id: id, init_data: compressed })
      .onConflictDoNothing();
  } catch (err) {
    // Seed failure is non-fatal: the editor seeds a blank workbook on open.
    log.warn(
      `Failed to seed sheet Y.Doc for ${id}: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  return { id, title };
}

export interface LoadedSheetState {
  id: string;
  title: string;
  workbook: {
    name?: string;
    sheetOrder?: string[];
    sheets?: Record<
      string,
      {
        name?: string;
        rowCount?: number;
        columnCount?: number;
        cellData?: Record<string, Record<string, CellData>>;
      }
    >;
  } | null;
  /** Summaries of queued chat edits no editor has applied yet. */
  pending?: string[];
}

function readSnapshotVector(yMeta: Y.Map<unknown>): SnapshotVector {
  const raw = yMeta.get(SHEET_META_KEYS.snapshotVector);
  if (typeof raw !== 'object' || raw === null) return {};
  const out: SnapshotVector = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'number') out[key] = value;
  }
  return out;
}

interface SetRangeValuesParams {
  subUnitId?: string;
  cellValue?: Record<string, Record<string, CellData | null | undefined> | undefined>;
}

/**
 * Best-effort application of the uncovered mutation-log tail onto the JSON
 * workbook, so @sheet context reflects edits made since the last compaction
 * (the snapshot alone can be arbitrarily stale — compaction may never have
 * run). Only `sheet.mutation.set-range-values` is interpreted (the dominant
 * mutation from typing and AI setValues/setFormula); structural mutations
 * (insert/remove row/col) are skipped, leaving that region approximate.
 */
function applyLogTailToWorkbook(ydoc: Y.Doc, workbook: NonNullable<LoadedSheetState['workbook']>) {
  const sheets = workbook.sheets;
  if (!sheets) return;
  const yMeta = ydoc.getMap<unknown>(SHEET_YDOC_KEYS.meta);
  const vector = readSnapshotVector(yMeta);
  const log = ydoc
    .getArray<unknown>(SHEET_YDOC_KEYS.mutations)
    .toArray()
    .filter(isSheetMutationEntry);
  for (const entry of uncoveredEntries(log, vector)) {
    if (entry.id !== 'sheet.mutation.set-range-values') continue;
    const params = entry.params as SetRangeValuesParams;
    const sheetId = params.subUnitId;
    if (!sheetId) continue;
    const sheet = sheets[sheetId];
    if (!sheet) continue;
    const cellData = (sheet.cellData ??= {});
    for (const [rowKey, rowObj] of Object.entries(params.cellValue ?? {})) {
      if (!rowObj) continue;
      const row = (cellData[rowKey] ??= {});
      for (const [colKey, cell] of Object.entries(rowObj)) {
        if (cell === null || cell === undefined) delete row[colKey];
        else row[colKey] = cell;
      }
    }
  }
}

/**
 * Server-side read of a sheet's current state for @mention context. Loads the
 * Y.Doc (snapshot + updates, like loadBoardYjsDoc), extracts the workbook
 * snapshot from sheetMeta, then folds in the uncovered mutation-log tail so
 * recent (uncompacted) edits are reflected.
 */
export async function loadSheetState(
  sheetId: string,
  userId: string
): Promise<LoadedSheetState | null> {
  const db = getPostgresInstance();

  const docResult = await db.query(
    `SELECT title FROM collaborative_documents
     WHERE id = $1::uuid AND document_subtype = $2 AND is_deleted = false
     AND (created_by = $3::uuid OR permissions ? $3::text
          OR id::text IN (SELECT gcs.content_id FROM group_content_shares gcs
                    INNER JOIN group_memberships gm ON gm.group_id = gcs.group_id AND gm.user_id = $3::uuid AND gm.is_active = TRUE
                    INNER JOIN groups lg ON lg.id = gm.group_id AND lg.deleted_at IS NULL
                    WHERE gcs.content_type = 'collaborative_documents'))`,
    [sheetId, SHEETS_SUBTYPE, userId]
  );
  if (docResult.length === 0) return null;
  const title = docResult[0].title as string;

  const ydoc = new Y.Doc();
  let hasData = false;

  const snapshotResult = await db.query(
    `SELECT snapshot_data, created_at FROM yjs_document_snapshots
     WHERE document_id = $1 ORDER BY version DESC LIMIT 1`,
    [sheetId]
  );
  if (snapshotResult.length > 0) {
    Y.applyUpdate(ydoc, await gunzipAsync(snapshotResult[0].snapshot_data as Buffer));
    hasData = true;
    const updates = await db.query(
      `SELECT update_data FROM yjs_document_updates
       WHERE document_id = $1 AND created_at > $2 ORDER BY created_at ASC`,
      [sheetId, snapshotResult[0].created_at]
    );
    for (const row of updates) {
      Y.applyUpdate(ydoc, await gunzipAsync(row.update_data as Buffer));
    }
  } else {
    const updates = await db.query(
      `SELECT update_data FROM yjs_document_updates
       WHERE document_id = $1 ORDER BY created_at ASC`,
      [sheetId]
    );
    for (const row of updates) {
      Y.applyUpdate(ydoc, await gunzipAsync(row.update_data as Buffer));
      hasData = true;
    }
    if (!hasData) {
      // Freshly created via chat: only the init seed exists.
      const init = await db.query(
        `SELECT init_data FROM collaborative_documents_init WHERE document_id = $1`,
        [sheetId]
      );
      if (init.length > 0) {
        Y.applyUpdate(ydoc, await gunzipAsync(init[0].init_data as Buffer));
        hasData = true;
      }
    }
  }
  if (!hasData) return { id: sheetId, title, workbook: null };

  const raw = ydoc.getMap<unknown>(SHEET_YDOC_KEYS.meta).get(SHEET_META_KEYS.snapshot);
  let workbook: LoadedSheetState['workbook'] = null;
  if (typeof raw === 'string' && raw.length > 0) {
    try {
      workbook = JSON.parse(raw) as LoadedSheetState['workbook'];
    } catch {
      workbook = null;
    }
  }
  if (workbook) {
    try {
      applyLogTailToWorkbook(ydoc, workbook);
    } catch (err) {
      // Non-fatal: fall back to the (possibly stale) snapshot on any surprise
      // in the mutation params shape.
      log.warn(
        `Failed to fold sheet log tail for ${sheetId}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }
  const pending = ydoc
    .getArray<PendingSheetOps>(SHEET_YDOC_KEYS.pendingOps)
    .toArray()
    .map((b) => b.summary || `${b.operations.length} Änderung(en)`);
  return { id: sheetId, title, workbook, ...(pending.length > 0 && { pending }) };
}

const MAX_CONTEXT_ROWS = 50;
const MAX_CONTEXT_COLS = 20;

/** Render a loaded sheet as markdown tables for LLM context injection. */
export function formatSheetAsContext(state: LoadedSheetState): string {
  const lines: string[] = [`### Tabelle: ${state.title}`];
  if (state.pending?.length) {
    lines.push(
      `Noch nicht angewendet (erscheinen beim nächsten Öffnen der Tabelle): ${state.pending.join('; ')}`
    );
  }
  const wb = state.workbook;
  if (!wb?.sheets || !wb.sheetOrder?.length) {
    lines.push('(Noch keine Inhalte)');
    return lines.join('\n');
  }

  for (const sheetId of wb.sheetOrder) {
    const sheet = wb.sheets[sheetId];
    if (!sheet?.cellData) continue;

    const rowIndices = Object.keys(sheet.cellData)
      .map(Number)
      .filter((n) => !Number.isNaN(n))
      .sort((a, b) => a - b);
    if (rowIndices.length === 0) continue;

    let maxCol = 0;
    for (const r of rowIndices) {
      for (const c of Object.keys(sheet.cellData[r] ?? {})) {
        maxCol = Math.max(maxCol, Number(c));
      }
    }
    const cols = Math.min(maxCol + 1, MAX_CONTEXT_COLS);
    const shownRows = rowIndices.filter((r) => r < MAX_CONTEXT_ROWS);

    lines.push(`\nBlatt „${sheet.name ?? sheetId}":\n`);
    const header = ['   ', ...Array.from({ length: cols }, (_, c) => columnLabel(c))];
    lines.push(`| ${header.join(' | ')} |`);
    lines.push(`| ${header.map(() => '---').join(' | ')} |`);
    for (const r of shownRows) {
      const cells = [`${r + 1}`];
      for (let c = 0; c < cols; c++) {
        const cell = sheet.cellData[r]?.[c];
        cells.push(escapeMarkdownCell(cell?.f ?? cell?.v ?? ''));
      }
      lines.push(`| ${cells.join(' | ')} |`);
    }
    const hidden = rowIndices.length - shownRows.length;
    if (hidden > 0) lines.push(`(… ${hidden} weitere Zeilen ausgelassen)`);
  }

  return lines.join('\n');
}
