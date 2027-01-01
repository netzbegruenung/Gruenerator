import type { PdfEditorMode } from './pdfUiStore';

export interface PdfToolDef {
  id: string;
  label: string;
  mode: PdfEditorMode;
  /** Position in the toolbar; the tool tasks each bring their own. */
  order: number;
}

/** Tools of the toolbar, sorted by `order`. Each tool task appends its own. */
export const pdfTools: PdfToolDef[] = [
  { id: 'select', label: 'Auswählen', mode: 'edit', order: 0 },
  { id: 'text', label: 'Text', mode: 'edit', order: 1 },
  { id: 'highlight', label: 'Markieren', mode: 'edit', order: 2 },
  { id: 'ink', label: 'Zeichnen', mode: 'edit', order: 3 },
  { id: 'shape', label: 'Formen', mode: 'edit', order: 4 },
  { id: 'comment', label: 'Kommentar', mode: 'edit', order: 5 },
  { id: 'image', label: 'Bild', mode: 'edit', order: 6 },
  { id: 'signature', label: 'Unterschrift', mode: 'edit', order: 7 },
  { id: 'redact', label: 'Schwärzen', mode: 'edit', order: 8 },
];
