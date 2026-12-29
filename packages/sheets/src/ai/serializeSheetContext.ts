import { columnLabel, escapeMarkdownCell } from '@gruenerator/contracts';
// Facade augmentations for the structure section (filter, rules, tables, notes).
import '@univerjs/preset-sheets-conditional-formatting';
import '@univerjs/preset-sheets-data-validation';
import '@univerjs/preset-sheets-filter';
import '@univerjs/preset-sheets-note';
import '@univerjs/preset-sheets-table';

import type { IRange } from '@univerjs/core';
import type { FWorkbook, FWorksheet } from '@univerjs/preset-sheets-core';

const MAX_ROWS = 200;
const MAX_COLS = 30;
const MAX_CHARS = 20_000;
/** Per structure line (merges, rules, notes, errors) — enough to orient, not a dump. */
const MAX_LIST = 20;
const MAX_NOTE_CHARS = 80;

function a1(r: IRange): string {
  const start = `${columnLabel(r.startColumn)}${r.startRow + 1}`;
  const end = `${columnLabel(r.endColumn)}${r.endRow + 1}`;
  return start === end ? start : `${start}:${end}`;
}

function listLine(label: string, items: string[]): string | null {
  if (items.length === 0) return null;
  const shown = items.slice(0, MAX_LIST).join(', ');
  return `- ${label}: ${shown}${items.length > MAX_LIST ? ` (+${items.length - MAX_LIST} weitere)` : ''}`;
}

/**
 * What the cell grid cannot show: freeze, merges, filter, tables, rules, notes
 * and formula errors on the active sheet. Without it the planner adds a second
 * filter, stacks rules on rules, or cannot answer "warum steht da #DIV/0!".
 */
function describeStructure(workbook: FWorkbook, sheet: FWorksheet): string[] {
  const sheetId = sheet.getSheetId();
  const freeze = sheet.getFreeze();
  const filterRange = sheet.getFilter()?.getRange().getA1Notation();
  const lines = [
    freeze.ySplit > 0 || freeze.xSplit > 0
      ? `- Fixiert: ${freeze.ySplit} Zeile(n), ${freeze.xSplit} Spalte(n)`
      : null,
    listLine(
      'Verbundene Zellen',
      sheet.getMergedRanges().map((r) => r.getA1Notation())
    ),
    filterRange ? `- Filter aktiv: ${filterRange}` : null,
    listLine(
      'Tabellen (Name: Bereich)',
      workbook
        .getTableList()
        .filter((t) => t.subUnitId === sheetId)
        .map((t) => `${t.name}: ${a1(t.range)}`)
    ),
    listLine(
      'Bedingte Formate',
      sheet
        .getConditionalFormattingRules()
        .map((cf) => `${cf.ranges.map(a1).join('+')} (${cf.rule.type})`)
    ),
    listLine(
      'Datenprüfung',
      sheet.getDataValidations().map(
        (dv) =>
          `${dv
            .getRanges()
            .map((r) => r.getA1Notation())
            .join('+')} (${dv.getCriteriaType()})`
      )
    ),
    listLine(
      'Notizen',
      sheet
        .getNotes()
        .map(
          (n) =>
            `${columnLabel(n.col)}${n.row + 1} „${n.note.replace(/\s+/g, ' ').slice(0, MAX_NOTE_CHARS)}“`
        )
    ),
    listLine(
      'Formelfehler',
      workbook
        .getAllFormulaError()
        .filter((e) => e.sheetName === sheet.getSheetName())
        .map((e) => `${columnLabel(e.column)}${e.row + 1} ${e.formula} → ${e.errorType}`)
    ),
  ].filter((line): line is string => line !== null);
  return lines.length > 0 ? ['\nStruktur des aktiven Blatts:', ...lines] : [];
}

/** Per-column tallies accumulated during the single render pass. */
interface ColumnStat {
  hasFormula: boolean;
  numeric: number;
  nonEmpty: number;
  fmt: string;
}

/**
 * Classify a column by its logical type + number format so the model knows HOW
 * to write changes: a date/currency/percent cell is a number + a format (never
 * a formatted string), a formula column holds `=…`. Returns null for empty or
 * plain-text columns (omitted to keep the legend short).
 */
function classifyColumn(st: ColumnStat): string | null {
  if (st.nonEmpty === 0 && !st.hasFormula) return null;
  if (st.hasFormula) return 'Formel';
  if (st.fmt) {
    const lower = st.fmt.toLowerCase();
    if (st.fmt.includes('%')) return 'Prozent (Zahl + Format)';
    if (/[€$£¥¤]/.test(st.fmt)) return 'Währung (Zahl + Format)';
    if (/[yd]/.test(lower)) return 'Datum (Zahl + Format)';
    return 'Zahl (formatiert)';
  }
  if (st.numeric > 0 && st.numeric >= st.nonEmpty / 2) return 'Zahl';
  return null; // plain-text columns intentionally omitted
}

/**
 * Serializes the active sheet into a model-readable markdown table with A1
 * coordinates, capped for token budget. Sent as chat context and as the
 * sheet state for the AI planning endpoint.
 */
export function serializeSheetContext(workbook: FWorkbook): string {
  const lines: string[] = [];
  let charCount = 0;
  const push = (line: string) => {
    lines.push(line);
    charCount += line.length + 1; // +1 for the join newline
  };

  const sheets = workbook.getSheets();
  const active = workbook.getActiveSheet();

  push(
    `Arbeitsblätter: ${sheets.map((s) => (s.getSheetId() === active.getSheetId() ? `**${s.getSheetName()}** (aktiv)` : s.getSheetName())).join(', ')}`
  );
  const selection = active.getActiveRange()?.getA1Notation();
  if (selection) {
    push(
      `Markiert: ${selection} — „das hier", „die markierten Zellen", „diese Spalte" meint diesen Bereich.`
    );
  }

  const lastRow = active.getLastRow();
  const lastCol = active.getLastColumn();
  if (lastRow < 0 || lastCol < 0) {
    push('\nDas aktive Arbeitsblatt ist leer.');
    return lines.join('\n');
  }

  const rows = Math.min(lastRow + 1, MAX_ROWS);
  const cols = Math.min(lastCol + 1, MAX_COLS);
  const range = active.getRange(0, 0, rows, cols);
  // Logical cell model ({ v, t, f }) — NOT the display string (a date serial
  // shows as "2022-12-05"); writing that string back would corrupt the typed
  // cell. Display values are shown only for formatted cells (readability), with
  // the column legend flagging the type. getValues() is no substitute: since
  // Univer 1.6.2 it skips the number format and returns the serial.
  const cellDatas = range.getCellDatas();
  const displays = range.getDisplayValues();
  const numberFormats = range.getNumberFormats();

  push(`\nAktives Blatt „${active.getSheetName()}" (A1:${columnLabel(cols - 1)}${rows}):\n`);

  const header = ['   ', ...Array.from({ length: cols }, (_, c) => columnLabel(c))];
  push(`| ${header.join(' | ')} |`);
  push(`| ${header.map(() => '---').join(' | ')} |`);

  // Single pass: render each row AND accumulate per-column type tallies (no
  // second full scan for the legend). Cap BEFORE emitting a row that would push
  // the context past MAX_CHARS, so the output stays within budget.
  const colStats: ColumnStat[] = Array.from({ length: cols }, () => ({
    hasFormula: false,
    numeric: 0,
    nonEmpty: 0,
    fmt: '',
  }));
  for (let r = 0; r < rows; r++) {
    if (charCount > MAX_CHARS) {
      push(`| … | (abgeschnitten – Zeilen ${r + 1}–${rows} ausgelassen) |`);
      break;
    }
    const cells = [`${r + 1}`];
    for (let c = 0; c < cols; c++) {
      const cell = cellDatas[r]?.[c];
      const numFmt = numberFormats[r]?.[c];
      let rendered: string | number | boolean;
      if (cell?.f && cell.f.length > 0) {
        rendered = cell.f; // formula text — what the model needs to see/edit
      } else if (numFmt && numFmt.length > 0) {
        rendered = displays[r]?.[c] ?? ''; // formatted (date/€/%) → show readable display
      } else {
        rendered = cell?.v ?? ''; // logical value (plain text/number)
      }
      cells.push(escapeMarkdownCell(rendered));

      const st = colStats[c]!;
      if (cell?.f) st.hasFormula = true;
      const v = cell?.v;
      if (v !== null && v !== undefined && v !== '') {
        st.nonEmpty++;
        if (typeof v === 'number') st.numeric++;
      }
      if (!st.fmt && numFmt && numFmt.length > 0) st.fmt = numFmt;
    }
    push(`| ${cells.join(' | ')} |`);
  }

  const legend = colStats
    .map((st, c) => {
      const kind = classifyColumn(st);
      return kind ? `${columnLabel(c)}=${kind}` : null;
    })
    .filter((x): x is string => x !== null)
    .join(', ');
  if (legend) push(`\nSpalten-Typen (beim Ändern beachten): ${legend}`);

  if (lastRow + 1 > rows || lastCol + 1 > cols) {
    push(
      `\n(Ausschnitt: ${rows}×${cols} von ${lastRow + 1}×${lastCol + 1} belegten Zeilen/Spalten)`
    );
  }

  for (const line of describeStructure(workbook, active)) push(line);

  return lines.join('\n');
}
