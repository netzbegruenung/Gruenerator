// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { GRID_EXIT_HINT, attachGridKeyboard, type GridWorkbook } from './gridKeyboard.js';

/** The two pieces of Univer's DOM the module relies on. */
function univerDom() {
  const root = document.createElement('div');
  root.innerHTML = `
    <div data-u-comp="defined-name"><input aria-label="Zellbezug" value="A1" /></div>
    <div data-u-comp="editor" id="__editor___INTERNAL_EDITOR__DOCS_NORMAL" contenteditable="true" tabindex="-1"></div>
  `;
  document.body.appendChild(root);
  const editor = root.querySelector<HTMLElement>('[data-u-comp="editor"]')!;
  const cellRef = root.querySelector<HTMLInputElement>('input')!;
  return { root, editor, cellRef };
}

function fakeWorkbook(
  cell: {
    a1: string;
    value: string;
    formula?: string;
    style?: { bl?: number; it?: number; ul?: { s?: number } };
    numfmt?: string;
    comment?: string;
  },
  editing = false,
  range: { a1: string; h: number; w: number } | null = null
) {
  let listener: (() => void) | null = null;
  const workbook: GridWorkbook = {
    isCellEditing: () => editing,
    getActiveCell: () => ({
      getA1Notation: () => cell.a1,
      getDisplayValue: () => cell.value,
      getFormula: () => cell.formula ?? '',
      getCellStyleData: () => cell.style ?? null,
      getNumberFormat: () => cell.numfmt ?? 'General',
      getComment: () =>
        cell.comment ? { getRichText: () => ({ toPlainText: () => cell.comment! }) } : null,
    }),
    getActiveRange: () =>
      range && {
        getA1Notation: () => range.a1,
        getHeight: () => range.h,
        getWidth: () => range.w,
      },
    onSelectionChange: (cb) => {
      listener = cb;
      return { dispose: () => (listener = null) };
    },
  };
  return { workbook, select: () => listener?.(), setEditing: (v: boolean) => (editing = v) };
}

let detach: (() => void) | null = null;
beforeEach(() => {
  document.body.innerHTML = '';
});
afterEach(() => {
  detach?.();
  detach = null;
});

test('Escape leaves the grid for the cell reference field', () => {
  const { root, editor, cellRef } = univerDom();
  const { workbook } = fakeWorkbook({ a1: 'A1', value: '' });
  detach = attachGridKeyboard(root, workbook, () => {});
  editor.focus();

  editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

  expect(document.activeElement).toBe(cellRef);
});

test('F6 leaves the grid, Escape does not while a cell is being edited', () => {
  const { root, editor, cellRef } = univerDom();
  const { workbook, setEditing } = fakeWorkbook({ a1: 'A1', value: '' });
  detach = attachGridKeyboard(root, workbook, () => {});
  editor.focus();
  setEditing(true);

  const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  editor.dispatchEvent(escape);
  expect(document.activeElement).toBe(editor);
  expect(escape.defaultPrevented).toBe(false);

  editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'F6', bubbles: true }));
  expect(document.activeElement).toBe(cellRef);
});

test('entering the grid names the cell and says how to leave', () => {
  const { root, editor } = univerDom();
  const { workbook } = fakeWorkbook({ a1: 'B3', value: '42' });
  const announce = vi.fn();
  detach = attachGridKeyboard(root, workbook, announce);

  editor.focus();

  expect(editor.getAttribute('role')).toBe('textbox');
  expect(editor.getAttribute('aria-label')).toBe('Zelle B3');
  expect(announce).toHaveBeenCalledWith(`Tabellenraster, B3, 42. ${GRID_EXIT_HINT}`);
});

test('a selection change is announced only while the grid has focus', () => {
  const { root, editor, cellRef } = univerDom();
  const cell = { a1: 'A1', value: '' };
  const { workbook, select } = fakeWorkbook(cell);
  const announce = vi.fn();
  detach = attachGridKeyboard(root, workbook, announce);

  cellRef.focus();
  select();
  expect(announce).not.toHaveBeenCalled();

  editor.focus();
  announce.mockClear();
  cell.a1 = 'A2';
  select();
  expect(announce).toHaveBeenCalledWith('A2, leer');
  expect(editor.getAttribute('aria-label')).toBe('Zelle A2');
});

test('a formula is announced with its text', () => {
  const { root, editor } = univerDom();
  const { workbook, select } = fakeWorkbook({ a1: 'B3', value: '42', formula: '=SUM(A1:A2)' });
  const announce = vi.fn();
  detach = attachGridKeyboard(root, workbook, announce);
  editor.focus();
  announce.mockClear();

  select();

  expect(announce).toHaveBeenCalledWith('B3, 42, Formel =SUM(A1:A2)');
});

test('a range of several cells is announced, a single cell range is not', () => {
  const { root, editor } = univerDom();
  const multi = fakeWorkbook({ a1: 'A1', value: '1' }, false, { a1: 'A1:C4', h: 4, w: 3 });
  const announce = vi.fn();
  detach = attachGridKeyboard(root, multi.workbook, announce);
  editor.focus();
  announce.mockClear();
  multi.select();
  expect(announce).toHaveBeenCalledWith('A1 bis C4 markiert, A1, 1');
  detach();

  const single = fakeWorkbook({ a1: 'A1', value: '1' }, false, { a1: 'A1', h: 1, w: 1 });
  detach = attachGridKeyboard(root, single.workbook, announce);
  announce.mockClear();
  single.select();
  expect(announce).toHaveBeenCalledWith('A1, 1');
});

test('announces formatting, number format and comment of the active cell', () => {
  const { root, editor } = univerDom();
  const { workbook, select } = fakeWorkbook({
    a1: 'B2',
    value: '12 %',
    style: { bl: 1, it: 1, ul: { s: 1 } },
    numfmt: '0.00%',
    comment: 'Quelle prüfen',
  });
  const announce = vi.fn();
  detach = attachGridKeyboard(root, workbook, announce);
  editor.focus();
  announce.mockClear();

  select();

  expect(announce).toHaveBeenCalledWith(
    'B2, 12 %, fett, kursiv, unterstrichen, Format Prozent, Kommentar: Quelle prüfen'
  );
});

test('says nothing extra for a plain General cell', () => {
  const { root, editor } = univerDom();
  const { workbook, select } = fakeWorkbook({ a1: 'A1', value: '42' });
  const announce = vi.fn();
  detach = attachGridKeyboard(root, workbook, announce);
  editor.focus();
  announce.mockClear();

  select();

  expect(announce).toHaveBeenCalledWith('A1, 42');
});

test.each([
  ['hh:mm:ss', 'Format Uhrzeit'],
  ['[h]:mm', 'Format Uhrzeit'],
  ['mm:ss', 'Format Uhrzeit'],
  ['dd.mm.yyyy', 'Format Datum'],
  ['dd.mm.yyyy hh:mm', 'Format Datum'],
  ['mmmm', 'Format Datum'],
  ['[Red]0.00', 'Zahlenformat [Red]0.00'],
])('names the number format %s as „%s“', (numfmt, label) => {
  const { root, editor } = univerDom();
  const { workbook, select } = fakeWorkbook({ a1: 'A1', value: 'x', numfmt });
  const announce = vi.fn();
  detach = attachGridKeyboard(root, workbook, announce);
  editor.focus();
  announce.mockClear();

  select();

  expect(announce).toHaveBeenCalledWith(`A1, x, ${label}`);
});
