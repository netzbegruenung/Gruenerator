import type { PdfEditorMode } from './pdfUiStore';

export interface PdfToolDef {
  id: string;
  label: string;
  mode: PdfEditorMode;
  order: number;
}

/** Tools of the toolbar. Task 9 appends its tools; `select` is the baseline. */
export const pdfTools: PdfToolDef[] = [
  { id: 'select', label: 'Auswählen', mode: 'edit', order: 0 },
  { id: 'signature', label: 'Unterschrift', mode: 'edit', order: 7 },
];
