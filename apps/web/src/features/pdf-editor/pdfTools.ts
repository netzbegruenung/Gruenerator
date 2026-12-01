import type { PdfEditorMode } from './pdfUiStore';

export interface PdfToolDef {
  id: string;
  label: string;
  mode: PdfEditorMode;
}

/** Tools of the toolbar. Task 9 appends its tools; `select` is the baseline. */
export const pdfTools: PdfToolDef[] = [{ id: 'select', label: 'Auswählen', mode: 'edit' }];
