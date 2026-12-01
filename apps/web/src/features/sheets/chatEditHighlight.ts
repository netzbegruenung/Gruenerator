import { columnIndex, columnLabel, type SheetOperation } from '@gruenerator/contracts';
import { type FUniver } from '@gruenerator/sheets';

export interface TouchedRange {
  /** Sheet name; '' = the active sheet (the op named none). */
  sheetId: string;
  range: string;
}

/**
 * The cells a batch of chat operations wrote to, read off the op targets.
 * Ops without a cell target (sheet management, deletes — the cells are gone)
 * contribute nothing.
 */
export function touchedRanges(ops: SheetOperation[]): TouchedRange[] {
  const out: TouchedRange[] = [];
  for (const op of ops) {
    const sheetId = ('sheet' in op ? op.sheet : null) ?? '';
    switch (op.type) {
      case 'insert_rows':
        out.push({ sheetId, range: `${op.at}:${op.at + op.count - 1}` });
        break;
      case 'insert_columns': {
        const start = columnIndex(op.at);
        if (start >= 0)
          out.push({ sheetId, range: `${op.at}:${columnLabel(start + op.count - 1)}` });
        break;
      }
      case 'set_formula':
      case 'set_hyperlink':
      case 'set_note':
        out.push({ sheetId, range: op.cell });
        break;
      case 'autofill':
        out.push({ sheetId, range: op.target });
        break;
      default:
        if ('range' in op && typeof op.range === 'string') out.push({ sheetId, range: op.range });
    }
  }
  return out;
}

const HIGHLIGHT_STYLE = { fill: 'rgba(250, 204, 21, 0.28)', stroke: 'rgb(202, 138, 4)' };

/**
 * Marks the ranges with Univer's selection-layer highlight (`highlightRanges`):
 * a local render decoration, not a command — nothing reaches the workbook,
 * the undo stack or Yjs, so collaborators never see it and a reload drops it.
 * Returns the cleanup.
 */
export function applyHighlight(univerAPI: FUniver, ranges: TouchedRange[]): () => void {
  const workbook = univerAPI.getActiveWorkbook();
  const disposables: Array<{ dispose: () => void }> = [];
  if (workbook) {
    for (const { sheetId, range } of ranges) {
      try {
        const sheet = (sheetId && workbook.getSheetByName(sheetId)) || workbook.getActiveSheet();
        disposables.push(sheet.highlightRanges([sheet.getRange(range)], HIGHLIGHT_STYLE));
      } catch {
        // A range Univer cannot resolve is simply not highlighted.
      }
    }
  }
  return () => {
    for (const d of disposables.splice(0)) d.dispose();
  };
}

/** „Rückgängig“: one Univer undo per step the batch pushed, then drop the highlight. */
export async function undoChatEdit(params: {
  undo: () => Promise<unknown>;
  steps: number;
  cleanup: () => void;
}): Promise<void> {
  for (let i = 0; i < params.steps; i++) await params.undo();
  params.cleanup();
}
