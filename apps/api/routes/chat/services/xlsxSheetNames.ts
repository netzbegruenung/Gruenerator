/**
 * Deterministic sheet-name extraction for uploaded .xlsx workbooks.
 *
 * The pandas codegen must know which sheets exist to answer cross-sheet
 * questions (the browser setup exposes them as `sheets['Name']`), and the
 * OCR text extraction (Docling/Mistral) gives no guarantee that sheet names
 * survive into the extracted text. An .xlsx is a zip whose xl/workbook.xml
 * lists the sheets in workbook order — reading that one entry is cheap and
 * exact. Fail-open: any parse problem returns null and the attachment text
 * simply stays unannotated.
 */
import AdmZip from 'adm-zip';

import { createLogger } from '../../../utils/logger.js';

const log = createLogger('XlsxSheetNames');

const SHEET_TAG = /<sheet\b[^>]*>/g;
const NAME_ATTR = /\sname="([^"]*)"/;
const HIDDEN_STATE_ATTR = /\sstate="(?:hidden|veryHidden)"/;

export interface XlsxSheet {
  name: string;
  hidden: boolean;
}

/** The five XML entities that can appear in an attribute value. */
function unescapeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

export function extractXlsxSheets(fileBytes: Buffer): XlsxSheet[] | null {
  try {
    const workbookXml = new AdmZip(fileBytes).readAsText('xl/workbook.xml');
    if (!workbookXml) return null;
    const sheets: XlsxSheet[] = [];
    for (const [tag] of workbookXml.matchAll(SHEET_TAG)) {
      const name = NAME_ATTR.exec(tag)?.[1];
      if (name === undefined) continue;
      sheets.push({ name: unescapeXml(name), hidden: HIDDEN_STATE_ATTR.test(tag) });
    }
    return sheets.length > 0 ? sheets : null;
  } catch (error) {
    log.warn(
      `Could not read workbook sheet names: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * Context line prepended to the extracted text of multi-sheet workbooks so
 * the codegen (and every other consumer of the attachment text) knows the
 * sheet map. Hidden sheets are left out of the list: the table text skips
 * them, so the model never sees their content. The browser setup still loads
 * every sheet (`pd.read_excel(sheet_name=None)`) and `df` is the first sheet
 * overall — so when that one is hidden, the note says so instead of
 * pointing `df` at a sheet that is not in the list. Single-visible-sheet
 * files stay unannotated unless `df` is a hidden sheet.
 */
export function describeWorkbookSheets(fileBytes: Buffer): string | null {
  const sheets = extractXlsxSheets(fileBytes);
  if (!sheets) return null;
  const visible = sheets.filter((s) => !s.hidden).map((s) => s.name);
  const first = sheets[0];
  if (visible.length < 2 && !first.hidden) return null;
  const dfSheet = first.hidden
    ? `das ausgeblendete Blatt '${first.name}'`
    : `das Blatt '${first.name}'`;
  return `[Arbeitsmappe mit ${visible.length} Blättern: ${visible.join(', ')}. Im Python-Interpreter ist df ${dfSheet}, alle Blätter sind über sheets['Blattname'] verfügbar.]`;
}
