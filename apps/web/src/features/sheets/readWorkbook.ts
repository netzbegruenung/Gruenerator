import { type IWorkbookData } from '@gruenerator/sheets';

import { decodeText } from '../boards/transfer/importTable';

/** Endungen, aus denen eine Univer-Arbeitsmappe wird (XLSX/XLS direkt, der Rest über SheetJS). */
export const SHEET_IMPORT_EXTENSIONS = ['.xlsx', '.xls', '.csv', '.tsv', '.ods'] as const;

const EXCEL = /\.(xlsx|xls)$/i;

export function titleFromFilename(filename: string): string {
  return (
    filename
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim() || 'Importierte Tabelle'
  );
}

/**
 * Wandelt eine Tabellendatei im Browser in eine Univer-Arbeitsmappe (LuckyExcel).
 * Das Ergebnis reist als `location.state.sheetTemplate` in den Editor, der es
 * beim ersten Öffnen ins Yjs-Dokument schreibt — kein Server-Endpoint.
 */
export async function readWorkbook(file: File): Promise<IWorkbookData> {
  // Lazy-loaded: pulls exceljs/xlsx/papaparse only when a user imports.
  const LuckyExcel = (await import('@mertdeveci55/univer-import-export')).default;
  let source: File;
  try {
    source = EXCEL.test(file.name) ? file : await asXlsx(file);
  } catch {
    throw new Error('Die Tabelle konnte nicht gelesen werden. Ist die Datei beschädigt?');
  }

  const workbook = await new Promise<IWorkbookData>((resolve, reject) => {
    const onOk = (data: IWorkbookData) => resolve(data);
    // LuckyExcel meldet englisch und technisch; für die Person zählt nur, dass die Datei nicht lesbar ist.
    const onErr = () =>
      reject(new Error('Die Tabelle konnte nicht gelesen werden. Ist die Datei beschädigt?'));
    const run = LuckyExcel.transformExcelToUniver(source, onOk, onErr);
    // The Excel path returns a Promise that can reject on failures the
    // library does not route through `onErr` (e.g. a corrupt workbook).
    // Without this the outer Promise never settles and the dialog — locked
    // shut while importing — hangs until a full page reload.
    Promise.resolve(run).catch(onErr);
  });

  if (!workbook?.sheetOrder?.length) {
    throw new Error('Die Datei enthält keine lesbaren Tabellenblätter.');
  }
  return workbook;
}

/**
 * LuckyExcel liest nur Excel sicher: sein CSV-Weg trennt nur am Komma und nur
 * UTF-8 — eine CSV aus deutschem Excel (Semikolon, Windows-1252) landete
 * komplett in Spalte A, TSV und ODS kann er gar nicht. SheetJS erkennt Trenner
 * und liest ODS, die Kodierung von Text bestimmt `decodeText`; als XLSX
 * weitergereicht nimmt LuckyExcel den Excel-Weg. `raw`: Textzellen bleiben, wie
 * sie in der Datei stehen.
 */
async function asXlsx(file: File): Promise<File> {
  const XLSX = await import('xlsx');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const book = /\.ods$/i.test(file.name)
    ? XLSX.read(bytes, { type: 'array', cellDates: true })
    : XLSX.read(decodeText(bytes), { type: 'string', raw: true });
  const out = XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new File([out], file.name.replace(/\.[^.]+$/, '.xlsx'));
}
