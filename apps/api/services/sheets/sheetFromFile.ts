/**
 * Eine Tabellendatei (XLSX, XLS, ODS, CSV) als Zellen für ein Sheet — ohne Modell.
 *
 * Der Chat ließ ein Modell eine angehängte Excel-Datei abtippen: `create_sheet`
 * schrieb die Werte neu (gekappt auf 60 Zeilen), `edit_sheet` sah den Anhang gar
 * nicht und meldete „keine konkrete Änderung". Gelesen wird deshalb die Datei
 * selbst, Zelle für Zelle; das Modell nennt nur, welche.
 *
 * Übernommen werden Werte und Formeln. Zahlformate, Farben, verbundene Zellen und
 * Diagramme nicht — dafür gibt es den Import im Workplace („Datei importieren …"),
 * der die Datei im Browser originalgetreu einliest. Datumswerte stehen als Text
 * TT.MM.JJJJ da, so wie Excel sie in Deutschland zeigt.
 */
import { columnLabel, type SheetCellValue, type SheetOperation } from '@gruenerator/contracts';
import * as XLSX from 'xlsx';

import { decodeCsv } from '../document-services/DocumentProcessingService/spreadsheetText.js';

import { type LoadedSheetState, type SheetStructure } from './SheetGenerationService.js';

/** Mehr gehört in den Import im Workplace, nicht in einen Chat-Auftrag. */
export const MAX_FILE_SHEETS = 10;
export const MAX_FILE_ROWS = 5000;
export const MAX_FILE_COLUMNS = 100;

export interface FileSheet {
  name: string;
  rows: SheetCellValue[][];
}

export interface FileTable {
  sheets: FileSheet[];
  /** Blätter, Zeilen oder Spalten über den Grenzen oben wurden weggelassen. */
  truncated: boolean;
}

const pad = (n: number): string => String(n).padStart(2, '0');

function dateText(value: Date): string {
  const d = new Date(Math.round(value.getTime() / 60_000) * 60_000);
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  if (d.getUTCFullYear() < 1900) return time;
  const date = `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
  return time === '00:00' ? date : `${date} ${time}`;
}

function cellValue(cell: XLSX.CellObject | undefined): SheetCellValue {
  if (!cell) return null;
  if (cell.f) return `=${cell.f}`;
  switch (cell.t) {
    case 'n':
      return typeof cell.v === 'number' ? cell.v : null;
    case 'b':
      return cell.v === true;
    case 'd':
      return cell.v instanceof Date ? dateText(cell.v) : String(cell.w ?? '');
    case 'z':
      return null;
    default: {
      const text = String(cell.w ?? cell.v ?? '');
      return text === '' ? null : text;
    }
  }
}

function isCsv(name: string, mimeType: string): boolean {
  return mimeType === 'text/csv' || name.toLowerCase().endsWith('.csv');
}

/** Liest die sichtbaren Blätter einer Tabellendatei; leere Ränder fallen weg. */
export function readTableFile(buffer: Buffer, name: string, mimeType: string): FileTable {
  const limits = { dense: true, sheetRows: MAX_FILE_ROWS + 1 } as const;
  const workbook = isCsv(name, mimeType)
    ? XLSX.read(decodeCsv(buffer), { ...limits, type: 'string', raw: true })
    : XLSX.read(buffer, { ...limits, type: 'buffer', cellDates: true, cellFormula: true });

  const hidden = new Set(
    (workbook.Workbook?.Sheets ?? []).filter((s) => s.Hidden).map((s) => s.name)
  );
  const visible = workbook.SheetNames.filter((n) => !hidden.has(n));
  let truncated = visible.length > MAX_FILE_SHEETS;

  const sheets: FileSheet[] = [];
  for (const sheetName of visible.slice(0, MAX_FILE_SHEETS)) {
    const data = (workbook.Sheets[sheetName]['!data'] ?? []) as Array<
      XLSX.CellObject[] | undefined
    >;
    if (data.length > MAX_FILE_ROWS) truncated = true;
    // `!data` ist dünn besetzt: eine leere Zeile ist eine Lücke, und `map` überspringt
    // Lücken — sie bliebe ein Loch statt einer leeren Zeile, und Univer verwirft dann
    // das ganze `set_range_values`. `Array.from` füllt jede Lücke.
    let rows = Array.from({ length: Math.min(data.length, MAX_FILE_ROWS) }, (_, r) => {
      const row = data[r] ?? [];
      if (row.length > MAX_FILE_COLUMNS) truncated = true;
      return Array.from({ length: Math.min(row.length, MAX_FILE_COLUMNS) }, (_, c) =>
        cellValue(row[c])
      );
    });
    // Leere Ränder unten und rechts gehören nicht zur Tabelle.
    while (rows.length > 0 && rows[rows.length - 1].every((v) => v === null)) rows.pop();
    const width = rows.reduce((w, row) => {
      let last = row.length;
      while (last > 0 && row[last - 1] === null) last--;
      return Math.max(w, last);
    }, 0);
    rows = rows.map((row) => Array.from({ length: width }, (_, i) => row[i] ?? null));
    sheets.push({ name: sheetName.slice(0, 31), rows });
  }
  return { sheets, truncated };
}

export function countRows(table: FileTable): number {
  return table.sheets.reduce((n, s) => n + s.rows.length, 0);
}

/**
 * Für `createSheetDocument`: Zeile 1 der Datei ist Zeile 1 der Tabelle — die
 * Struktur nennt sie `columns`, beschrieben wird sie wie jede andere Zeile.
 */
export function fileTableToStructure(table: FileTable, title: string): SheetStructure {
  return {
    title,
    sheets: table.sheets.map((sheet) => {
      const [first = [], ...rest] = sheet.rows;
      return {
        name: sheet.name,
        columns: first.map((v) => (v === null ? '' : String(v))),
        rows: rest,
      };
    }),
  };
}

/** Was vom Zielsheet bekannt sein muss, um es zu ersetzen. */
export interface ExistingSheet {
  name: string;
  rowCount: number;
  columnCount: number;
  /** Belegter Bereich in A1-Schreibweise, null bei einem leeren Blatt. */
  usedRange: string | null;
}

/** Größe eines Blatts, das `add_sheet` anlegt (`workbook.create(name, 1000, 26)`). */
const NEW_SHEET_ROWS = 1000;
const NEW_SHEET_COLUMNS = 26;
/** Zeilen je `set_range_values` — hält jeden Stapel unter dem Body-Limit von Hocuspocus. */
const ROWS_PER_OP = 200;
/** Text, den Univer beim Schreiben in eine Zahl umwandeln würde. */
const NUMERIC_TEXT = /^\s*[+-]?(\d+([.,]\d*)?|[.,]\d+)([eE][+-]?\d+)?\s*$/;

export interface ReplacePlan {
  operations: SheetOperation[];
  /** Blätter des Ziels, die die Datei nicht hat — sie bleiben unverändert stehen. */
  untouched: string[];
}

/**
 * Ersetzt den Inhalt eines Sheets durch die Datei. Ein Blatt gleichen Namens
 * wird geleert und neu beschrieben; die übrigen Blätter der Datei nehmen der
 * Reihe nach die übrigen Blätter des Ziels ein (umbenannt), dann kommen neue
 * dazu. Blätter des Ziels ohne Gegenstück bleiben stehen — gelöscht wird nur,
 * was überschrieben wird. Das Leeren (`clear_range`) löst die Rückfrage aus.
 */
export function planReplaceFromFile(table: FileTable, existing: ExistingSheet[]): ReplacePlan {
  const operations: SheetOperation[] = [];
  const free = existing.filter((e) => !table.sheets.some((s) => s.name === e.name));

  for (const sheet of table.sheets) {
    const target = existing.find((e) => e.name === sheet.name) ?? free.shift() ?? null;
    let rowCount = NEW_SHEET_ROWS;
    let columnCount = NEW_SHEET_COLUMNS;
    if (target) {
      if (target.usedRange) {
        operations.push({ type: 'clear_range', range: target.usedRange, sheet: target.name });
      }
      if (target.name !== sheet.name) {
        operations.push({ type: 'rename_sheet', sheet: target.name, name: sheet.name });
      }
      rowCount = target.rowCount;
      columnCount = target.columnCount;
    } else {
      operations.push({ type: 'add_sheet', name: sheet.name });
    }

    const width = sheet.rows[0]?.length ?? 0;
    if (sheet.rows.length === 0 || width === 0) continue;
    // Univer schreibt nicht über den Rand eines Blatts hinaus.
    if (sheet.rows.length > rowCount) {
      operations.push({
        type: 'insert_rows',
        at: rowCount,
        count: sheet.rows.length - rowCount,
        sheet: sheet.name,
      });
    }
    if (width > columnCount) {
      operations.push({
        type: 'insert_columns',
        at: columnLabel(columnCount - 1),
        count: width - columnCount,
        sheet: sheet.name,
      });
    }
    for (let start = 0; start < sheet.rows.length; start += ROWS_PER_OP) {
      const values = sheet.rows.slice(start, start + ROWS_PER_OP);
      operations.push({
        type: 'set_range_values',
        range: `A${start + 1}:${columnLabel(width - 1)}${start + values.length}`,
        values,
        sheet: sheet.name,
      });
    }
    // Univer macht aus Text, der wie eine Zahl aussieht, eine Zahl — aus der PLZ
    // „01067" würde 1067. Solche Zellen noch einmal als Text.
    sheet.rows.forEach((row, r) =>
      row.forEach((value, c) => {
        if (typeof value === 'string' && NUMERIC_TEXT.test(value)) {
          const cell = `${columnLabel(c)}${r + 1}`;
          operations.push({
            type: 'set_range_values',
            range: `${cell}:${cell}`,
            values: [[value]],
            asText: true,
            sheet: sheet.name,
          });
        }
      })
    );
  }
  return { operations, untouched: free.map((e) => e.name) };
}

/** Blätter des geladenen Sheets in Reihenfolge, mit Größe und belegtem Bereich. */
export function existingSheetsOf(state: LoadedSheetState): ExistingSheet[] {
  const wb = state.workbook;
  if (!wb?.sheets) return [];
  const order = wb.sheetOrder?.length ? wb.sheetOrder : Object.keys(wb.sheets);
  return order.flatMap((id) => {
    const sheet = wb.sheets?.[id];
    if (!sheet) return [];
    let maxRow = -1;
    let maxCol = -1;
    for (const [rowKey, row] of Object.entries(sheet.cellData ?? {})) {
      const r = Number(rowKey);
      if (Number.isNaN(r)) continue;
      for (const [colKey, cell] of Object.entries(row ?? {})) {
        const c = Number(colKey);
        if (Number.isNaN(c) || !cell || (cell.v === undefined && cell.f === undefined)) continue;
        maxRow = Math.max(maxRow, r);
        maxCol = Math.max(maxCol, c);
      }
    }
    return [
      {
        name: sheet.name ?? id,
        rowCount: sheet.rowCount ?? NEW_SHEET_ROWS,
        columnCount: sheet.columnCount ?? NEW_SHEET_COLUMNS,
        usedRange: maxRow < 0 ? null : `A1:${columnLabel(maxCol)}${maxRow + 1}`,
      },
    ];
  });
}
