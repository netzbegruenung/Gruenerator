/**
 * Keyboard exit and screen-reader output for Univer's cell grid (#6270).
 *
 * The grid is a canvas. Keyboard focus sits in Univer's hidden cell editor
 * (a `contenteditable` div without role or name), and Univer takes Tab,
 * Shift+Tab, Escape and F6 for moving between cells — measured in the axe
 * lane, none of them left the grid (WCAG 2.1.2), and a screen reader heard
 * neither the cell nor its content (4.1.2).
 *
 * - Escape (when no cell is being edited) and F6 move focus to the cell
 *   reference field, from where Tab reaches the rest of the page.
 * - Entering the grid says where you are and how to get out again.
 * - Every selection change says the cell and its value ("B3, 42"), a formula
 *   as well ("B3, 42, Formel =SUM(A1:A2)"), and a range of more than one cell
 *   as such ("A1 bis C4 markiert"), through the host's announcer — this package has no live region of its own.
 * - Formatting of the active cell follows when set: "fett", "kursiv", "unterstrichen",
 *   "Format Prozent/Währung/Datum/Zahlenformat …" (not for General), and
 *   "Kommentar: …" / "Notiz: …" when the cell carries one.
 */

/** Univer's id for the cell editor (`DOCS_NORMAL_EDITOR_UNIT_ID_KEY`). */
const GRID_EDITOR = '[data-u-comp="editor"][id$="__INTERNAL_EDITOR__DOCS_NORMAL"]';
const EXIT_TARGET = '[data-u-comp="defined-name"] input';

export const GRID_EXIT_HINT = 'Mit Escape oder F6 verlässt du das Raster.';

interface GridCell {
  getA1Notation(): string;
  getDisplayValue(): string;
  /** Empty for a constant; the formula text (with leading `=`) otherwise. */
  getFormula(): string;
  /** `bl`/`it` are Univer's BooleanNumber (1 = on), `ul.s` likewise. */
  getCellStyleData?(): { bl?: number; it?: number; ul?: { s?: number } } | null;
  /** Number-format pattern (`FRange.getNumberFormat`); "General" when unset. */
  getNumberFormat?(): string;
  /** Thread comment (`getComment`) and note (`getNote`) of the cell. */
  getComment?(): { getRichText(): { toPlainText(): string } } | null | undefined | void;
  getNote?(): { note: string } | null | undefined | void;
}

interface GridRange {
  getA1Notation(): string;
  getHeight(): number;
  getWidth(): number;
}

/** The part of Univer's `FWorkbook` this module uses. */
export interface GridWorkbook {
  isCellEditing(): boolean;
  getActiveCell(): GridCell | null;
  getActiveRange(): GridRange | null;
  onSelectionChange(callback: () => void): { dispose(): void };
}

function formatLabel(pattern: string): string | null {
  const p = pattern.trim();
  if (!p || p.toLowerCase() === 'general' || p === '@') return null;
  if (p.includes('%')) return 'Format Prozent';
  if (/[$€£¥]/.test(p)) return 'Format Währung';
  // Elapsed time ([h]:mm, [mm]:ss) lives in brackets; other [..] sections
  // (colours, locales) and quoted text are no date or time parts.
  const elapsed = /\[(h+|m+|s+)\]/i.test(p);
  const bare = p.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
  // y or d means a date, with or without a time. Without them, h or s means a
  // time; m alone is ambiguous (month or minute) and stays a date, as in Excel.
  if (/[yd]/i.test(bare)) return 'Format Datum';
  if (elapsed || /[hs]/i.test(bare)) return 'Format Uhrzeit';
  if (/m/i.test(bare)) return 'Format Datum';
  return `Zahlenformat ${p}`;
}

function describeFormatting(cell: GridCell): string[] {
  const parts: string[] = [];
  const style = cell.getCellStyleData?.();
  if (style?.bl === 1) parts.push('fett');
  if (style?.it === 1) parts.push('kursiv');
  if (style?.ul?.s === 1) parts.push('unterstrichen');
  const format = formatLabel(cell.getNumberFormat?.() ?? '');
  if (format) parts.push(format);
  const comment = cell.getComment?.()?.getRichText().toPlainText().trim();
  if (comment) parts.push(`Kommentar: ${comment}`);
  const note = cell.getNote?.()?.note.trim();
  if (note) parts.push(`Notiz: ${note}`);
  return parts;
}

function describe(cell: GridCell): string {
  const value = cell.getDisplayValue().trim();
  const formula = cell.getFormula().trim();
  const extras = describeFormatting(cell);
  return `${cell.getA1Notation()}, ${value || 'leer'}${formula ? `, Formel ${formula}` : ''}${
    extras.length ? `, ${extras.join(', ')}` : ''
  }`;
}

/** "A1 bis C4 markiert" for more than one cell, else null (the cell speaks for itself). */
function describeRange(range: GridRange | null): string | null {
  if (!range || range.getHeight() * range.getWidth() <= 1) return null;
  const [from, to] = range.getA1Notation().split(':');
  return from && to ? `${from} bis ${to} markiert` : null;
}

function isGridEditor(node: EventTarget | null): node is HTMLElement {
  return node instanceof HTMLElement && node.matches(GRID_EDITOR);
}

export function attachGridKeyboard(
  root: HTMLElement,
  workbook: GridWorkbook,
  announce: (message: string) => void
): () => void {
  const label = (editor: HTMLElement, cell: GridCell | null) => {
    editor.setAttribute('role', 'textbox');
    editor.setAttribute('aria-label', cell ? `Zelle ${cell.getA1Notation()}` : 'Zelle');
    editor.setAttribute('aria-keyshortcuts', 'Escape F6');
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!isGridEditor(event.target)) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const leave = event.key === 'F6' || (event.key === 'Escape' && !workbook.isCellEditing());
    if (!leave) return;
    const exit = root.querySelector<HTMLElement>(EXIT_TARGET);
    if (!exit) return;
    event.preventDefault();
    event.stopPropagation();
    exit.focus();
  };

  const onFocusIn = (event: FocusEvent) => {
    if (!isGridEditor(event.target) || isGridEditor(event.relatedTarget)) return;
    const cell = workbook.getActiveCell();
    label(event.target, cell);
    announce(`Tabellenraster${cell ? `, ${describe(cell)}` : ''}. ${GRID_EXIT_HINT}`);
  };

  const selection = workbook.onSelectionChange(() => {
    const editor = document.activeElement;
    // Only the person moving through the grid hears it — not a selection set
    // by code while focus is elsewhere.
    if (!isGridEditor(editor) || !root.contains(editor)) return;
    const cell = workbook.getActiveCell();
    if (!cell) return;
    label(editor, cell);
    const range = describeRange(workbook.getActiveRange());
    announce(range ? `${range}, ${describe(cell)}` : describe(cell));
  });

  // Capture: Univer handles these keys on the editor itself and would move
  // the selection before a bubbling listener ran.
  root.addEventListener('keydown', onKeyDown, true);
  root.addEventListener('focusin', onFocusIn);
  return () => {
    root.removeEventListener('keydown', onKeyDown, true);
    root.removeEventListener('focusin', onFocusIn);
    selection.dispose();
  };
}
