import { DOCUMENT_IMPORT_EXTENSIONS } from '../docs/importDocument';
import { SHEET_IMPORT_EXTENSIONS } from '../sheets/readWorkbook';

/**
 * Welcher Import eine Datei bekommt, entscheidet ihre Endung. PDFs und Tabellen sind
 * offen: ob ein Board oder ein Tabellenblatt entsteht, sieht erst der Dialog an
 * der Kopfzeile (`looksLikeTaskList`).
 */
export type ImportRoute =
  | { kind: 'pdf' }
  | { kind: 'document'; presentation: boolean }
  | { kind: 'boardJson' }
  | { kind: 'table' }
  | { kind: 'unsupported' };

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot < 0 ? '' : fileName.slice(dot).toLowerCase();
}

const includes = (list: readonly string[], ext: string) => list.includes(ext);

export function routeForFile(fileName: string): ImportRoute {
  const ext = extensionOf(fileName);
  // A PDF can stay a PDF (PDF-Editor) or become a text document; the dialog asks.
  if (ext === '.pdf') return { kind: 'pdf' };
  if (includes(DOCUMENT_IMPORT_EXTENSIONS, ext)) {
    return { kind: 'document', presentation: ext === '.pptx' };
  }
  if (ext === '.json') return { kind: 'boardJson' };
  if (includes(SHEET_IMPORT_EXTENSIONS, ext)) return { kind: 'table' };
  return { kind: 'unsupported' };
}

/** Dateiauswahl des Dialogs: alles, was `routeForFile` annimmt. */
export const IMPORT_ACCEPT = {
  'application/pdf': ['.pdf'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'application/msword': ['.doc'],
  'application/vnd.oasis.opendocument.text': ['.odt'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'],
  'text/plain': ['.txt'],
  'text/markdown': ['.md', '.markdown'],
  'application/json': ['.json'],
  'text/csv': ['.csv'],
  'text/tab-separated-values': ['.tsv'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'application/vnd.ms-excel': ['.xls'],
  'application/vnd.oasis.opendocument.spreadsheet': ['.ods'],
} as const;
