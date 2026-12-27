/**
 * Attachment Processing Service
 *
 * Handles processing of chat attachments:
 * - Separates images from documents
 * - Extracts text from documents via OCR
 * - Injects image attachments into AI messages for vision models
 */

import { OCRService } from '../../../services/OcrService/index.js';
import { createLogger } from '../../../utils/logger.js';

import { renderTurnMaterial } from './materialItems.js';
import { extractPdfTables, pdfTableFileName, tableToCsv } from './pdfTableCsv.js';
import { describeWorkbookSheets } from './xlsxSheetNames.js';

import type {
  ProcessedAttachment,
  ImageAttachment,
  TurnMaterialItem,
} from '../../../agents/langgraph/ChatGraph/types.js';
import type { ModelMessage } from 'ai';

const log = createLogger('AttachmentProcessing');

const ocrService = new OCRService();

export const IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * The composer converts a large paste into this synthetic text attachment —
 * see `packages/chat/src/lib/pastedText.ts`. The name is wire-frozen (F0):
 * shipped clients keep sending it, so it doubles as the detection key here.
 */
export const PASTED_TEXT_ATTACHMENT_NAME = 'Eingefügter Text.txt';

/** Is this attachment the composer's synthetic paste file? */
export function isPastedTextAttachment(name: string, mimeType: string): boolean {
  return name === PASTED_TEXT_ATTACHMENT_NAME && mimeType === 'text/plain';
}

/**
 * Überschrift eines eingefügten Texts im Material dieses Turns.
 *
 * Ein Paste ist keine hochgeladene Datei, sondern ein Teil der Nachricht. Stand
 * er als `### Eingefügter Text.txt (Volltext-Auszug)` unter ANGEHÄNGTE DOKUMENTE,
 * las das Modell „Hier sind die Termine" als Nachricht OHNE Termine und fragte
 * zurück, ob die Liste „aus dem angehängten Dokument" gemeint sei — 2 von 3
 * Läufen, lokal wie auf gruenerator.eu (#5423).
 */
export const PASTED_TEXT_HEADING = 'Eingefügter Text (von der Person in diese Nachricht eingefügt)';

/** Wie viele Zeichen vom Anfang eines eingefügten Texts seine Überschrift trägt. */
const PASTE_OPENING_CHARS = 70;

const PASTE_TIME_FORMAT = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

/** Die ersten Worte eines eingefügten Texts, an einer Wortgrenze gekürzt. */
export function pasteOpening(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= PASTE_OPENING_CHARS) return flat;
  const cut = flat.slice(0, PASTE_OPENING_CHARS);
  const space = cut.lastIndexOf(' ');
  return `${space > PASTE_OPENING_CHARS / 2 ? cut.slice(0, space) : cut}…`;
}

/**
 * Was einen eingefügten Text aus einem früheren Turn von den anderen
 * unterscheidet. Jeder Paste heisst `Eingefügter Text.txt` (der Name ist F0):
 * ohne Zeitpunkt und Anfang standen in einem Thread fünf gleich überschriebene
 * Blöcke, und auf „ganze text bitte" nahm das Modell den Mail-Entwurf vom 30.10.
 * statt des Pressespiegels von eben (Thread 68fbdea9, 02.11.2026).
 */
export interface EarlierPaste {
  text: string;
  createdAt: Date;
  /** Der jüngste eingefügte Text unter den früheren. */
  newest: boolean;
}

/**
 * Die `###`-Überschrift eines Material-Abschnitts, ohne die Rauten. `earlier`
 * gesetzt: der Abschnitt stammt aus einem früheren Turn und trägt, ob er voll
 * oder nur zusammengefasst vorliegt. `paste` macht einen früheren eingefügten
 * Text unterscheidbar (siehe {@link EarlierPaste}).
 */
export function materialSectionHeading(
  name: string,
  mimeType: string,
  earlier?: 'Volltext-Auszug' | 'Zusammenfassung',
  paste?: EarlierPaste
): string {
  const pasted = isPastedTextAttachment(name, mimeType);
  if (!earlier) return pasted ? PASTED_TEXT_HEADING : `${name} (Volltext-Auszug)`;
  if (!pasted) return `${name} (${earlier})`;
  if (!paste) return `Eingefügter Text aus einer früheren Nachricht (${earlier})`;
  const when = PASTE_TIME_FORMAT.format(paste.createdAt);
  const status = paste.newest ? `zuletzt eingefügt, ${earlier}` : earlier;
  return `Eingefügter Text aus einer früheren Nachricht vom ${when}, beginnt mit „${pasteOpening(paste.text)}“ (${status})`;
}

/**
 * Die Wörter, aus denen eine getippte Zeile bestehen darf, die nur auf den
 * eingefügten Text zeigt: Blick-Verben, Namen für den Text, Füllwörter. Bewusst
 * eine geschlossene Liste — jedes Wort mit eigenem Inhalt („Termine", „kürze",
 * „Stöglehner") macht die Zeile zu einer Aussage, und dann bleibt der Paste
 * Material zu ihr (#5423).
 */
const PASTE_POINTER_WORDS = new Set([
  // schauen, lesen
  'schau',
  'schaue',
  'schaut',
  'sieh',
  'siehe',
  'seht',
  'lies',
  'lest',
  'guck',
  'gucke',
  'check',
  'checke',
  'beachte',
  // der Text selbst
  'file',
  'datei',
  'anhang',
  'anlage',
  'text',
  'dokument',
  'nachricht',
  'auftrag',
  'aufgabe',
  'eingefügt',
  'eingefügte',
  'eingefügten',
  'eingefügter',
  'eingefügtes',
  'folgend',
  'folgende',
  'folgenden',
  'folgendes',
  'unten',
  'oben',
  'hier',
  'anbei',
  // Füllwörter
  'in',
  'ins',
  'im',
  'an',
  'auf',
  'nach',
  'da',
  'darin',
  'drin',
  'rein',
  'hinein',
  'und',
  'mal',
  'bitte',
  'doch',
  'noch',
  'nochmal',
  'einmal',
  'das',
  'die',
  'den',
  'dem',
  'der',
  'des',
  'mein',
  'meine',
  'meinen',
  'meinem',
  'meiner',
  'dein',
  'deine',
  'ich',
  'du',
  'dir',
]);

/** Länger als das ist keine Zeile, die nur zeigt. */
const PASTE_POINTER_MAX_CHARS = 60;

/**
 * Zeigt die getippte Zeile nur auf den eingefügten Text, ohne selbst etwas zu
 * sagen („schau in das file:", „siehe Anhang", „hier mein Auftrag:")? Dann trägt
 * sie nicht mehr als eine leere Eingabezeile, und der Paste ist die Nachricht.
 */
export function isPastePointer(typedText: string): boolean {
  const text = typedText.trim();
  if (text.length === 0 || text.length > PASTE_POINTER_MAX_CHARS) return false;
  const words = text
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter(Boolean);
  return words.length > 0 && words.every((w) => PASTE_POINTER_WORDS.has(w));
}

/** Auftrags- und Verknüpfungswörter: ein Wort daraus macht aus „Hier die Liste" einen Auftrag. */
const PRESENTING_ORDER_WORD_RE =
  /(?<!\p{L})(?:bitte|und|oder|mach\p{L}*|erstell\p{L}*|schreib\p{L}*|fass\p{L}*|k[üu]rz\p{L}*|[üu]bersetz\p{L}*|korrigier\p{L}*|pr[üu]f\p{L}*|check\p{L}*|antwort\p{L}*|beantwort\p{L}*|zusammen\p{L}*|daraus|draus|kannst|k[öo]nntest|soll\p{L}*|zum|zur|wie|was|welche\p{L}*|warum)(?!\p{L})/iu;

const PRESENTING_LINE_RE =
  /^(?:hier|anbei)(?:\s+(?:sind|ist))?(?:\s+(?:der|die|das|den|dem|ein|eine|mein|meine|meinen|deine|unsere|unser|alle))?(?:\s+[\p{L}-]+){1,3}\s*[:.]?$/iu;

/**
 * Stellt die getippte Zeile den Paste nur vor („Hier sind die Termine", „Anbei
 * die Liste", „Hier der Text:") und sagt sonst nichts? Strenger als
 * {@link isPastePointer} und absichtlich getrennt: der Zeiger macht den Paste
 * zur Nachricht (der Inhalt wird als Auftrag ausgeführt, #5459), eine bloß
 * vorstellende Zeile lässt ihn Material bleiben. Nur der Klassifikator liest
 * das, um dafür keine erzwungene Notebook-Suche zu bezahlen (#5484). Keine
 * Frage, kein Satzzeichen im Innern, kein Auftragswort.
 */
export function presentsPasteOnly(typedText: string): boolean {
  const text = typedText.trim();
  if (text.length === 0 || text.length > PASTE_POINTER_MAX_CHARS) return false;
  return PRESENTING_LINE_RE.test(text) && !PRESENTING_ORDER_WORD_RE.test(text);
}

/**
 * When the composer text is empty, the paste IS the prompt: return its decoded
 * text plus the attachment list without the paste files, so the caller can
 * promote the text into the user message instead of the untrusted-material
 * channel (whose hierarchy rule forbids executing instructions found there —
 * the model then answers "du hast mir keine Aufgabe gestellt", QA 08/2026).
 *
 * A typed line that only points at the paste ({@link isPastePointer}) counts as
 * empty; it stays in front of the promoted text. Live 07.11.2026 (thread
 * 68fbdea9): „schau in das file:" kept a pasted order as material, the model
 * read „das file" as an earlier question, and the order never ran.
 *
 * Returns null when there is typed text of its own (the paste stays reference
 * material) or no promotable paste.
 */
export function extractPromotablePasteText(
  attachments: ProcessedAttachment[] | undefined,
  typedText: string
): { pasteText: string; remaining: ProcessedAttachment[] } | null {
  const typed = typedText.trim();
  if (!attachments?.length || (typed.length > 0 && !isPastePointer(typed))) return null;
  const pasteText = attachments
    .filter((a) => isPastedTextAttachment(a.name, a.type))
    .map((a) => Buffer.from(a.data, 'base64').toString('utf8').trim())
    .filter((t) => t.length > 0)
    .join('\n\n');
  if (pasteText.length === 0) return null;
  return {
    pasteText: typed.length > 0 ? `${typed}\n\n${pasteText}` : pasteText,
    remaining: attachments.filter((a) => !isPastedTextAttachment(a.name, a.type)),
  };
}

/** Max raw bytes of a tabular file we persist for reload-rehydration (~2 MB).
 *  Larger sheets keep full-text context but no reload-compute (avoids row bloat). */
const MAX_TABULAR_BYTES_PERSISTED = 2 * 1024 * 1024;

/** Max raw bytes of a PDF we persist (every PDF, fillable or not: the PDF-Editor
 *  opens a chat attachment from these bytes, and `fill_pdf_form` uses them on
 *  follow-up turns). Its own (larger) cap: PDFs carry page graphics. Whether the
 *  PDF is a fillable form is tracked separately (`pdfFillable`). */
const MAX_PDF_BYTES_PERSISTED = 8 * 1024 * 1024;

/** Max raw bytes of a photo we persist so a later turn can still look at or
 *  edit it (`bild_ansehen` / `edit_image` with `bild`). Without the bytes a
 *  photo did not survive its own turn: „Soll ich?" — „Ja" found nothing to edit
 *  and the model invented a failed call (#5879). Same cap as the form PDFs; a
 *  larger photo stays usable in its own turn, the bytes are in the request. */
const MAX_IMAGE_BYTES_PERSISTED = 8 * 1024 * 1024;

/**
 * Does this PDF carry an interactive AcroForm? The verdict is stored apart from
 * the bytes (`pdfFillable`) and gates the form tools. Fail-closed: an unreadable
 * PDF is treated as not fillable.
 */
async function isFillablePdf(bytes: Buffer): Promise<boolean> {
  try {
    const { readFormFields } = await import('../../../services/pdfForm/pdfFormService.js');
    return (await readFormFields(bytes)).length > 0;
  } catch {
    return false;
  }
}

/**
 * Detect a tabular attachment (CSV/Excel/ODS) by name or MIME type. Mirrors the
 * frontend `isTabularFile` in `@gruenerator/chat` spreadsheetSetup — kept in sync
 * so the backend can steer the model toward the in-browser pandas interpreter
 * whenever the composer has bridged a spreadsheet into the `df` session store.
 */
export function isTabularAttachment(name: string, mimeType: string): boolean {
  const lower = name.toLowerCase();
  return (
    mimeType === 'text/csv' ||
    lower.endsWith('.csv') ||
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    mimeType.includes('spreadsheetml.sheet') ||
    mimeType.includes('ms-excel')
  );
}

/** Eine Tabelle dieses Turns: Text für den Codegen, Bytes (base64, bis 2 MB)
 *  für `create_sheet`/`edit_sheet` mit `datei`. */
export interface TurnTabularFile {
  name: string;
  text: string;
  mimeType: string;
  data?: string;
}

/** Die Tabellen dieses Turns für den Codegen von `tabelle_auswerten` und den
 *  Datei-Import ins Sheet — die hochgeladenen und die aus einem PDF abgeleiteten (#6174). */
export function turnTabularTextsOf(
  processedMeta: readonly ProcessedAttachmentMeta[]
): TurnTabularFile[] {
  return processedMeta
    .filter((m) => !m.isImage && m.extractedText && isTabularAttachment(m.name, m.mimeType))
    .map((m) => ({
      name: m.name,
      text: m.extractedText ?? '',
      mimeType: m.mimeType,
      ...(m.fileData != null && { data: m.fileData }),
    }));
}

export interface ProcessedAttachmentMeta {
  name: string;
  mimeType: string;
  sizeBytes: number;
  isImage: boolean;
  extractedText: string | null;
  /** Page count from the OCR extraction (PDFs only) — display metadata for the
   *  attachment chips, persisted so it survives a thread reload. */
  pageCount?: number;
  /** Base64 image bytes, set for images only — used to generate a persistent
   *  vision description (summary) for multi-turn image memory. */
  imageData?: string;
  /** Base64 raw bytes. Set for tabular files (CSV/Excel/ODS), so the in-browser
   *  pandas interpreter can be rehydrated after a thread reload, and for every
   *  PDF up to 8 MB (PDF-Editor, `fill_pdf_form` on follow-up turns). Consumers
   *  MUST filter by mimeType — see getThreadTabularFiles. */
  fileData?: string;
  /** PDFs only: the upload-time AcroForm verdict (`isFillablePdf`). Independent
   *  of `fileData` — a plain PDF keeps its bytes but is not a form. */
  pdfFillable?: boolean;
  /** Qdrant document id, set by `enrichContext` once it vectorized this file in
   *  THIS turn. Its only job is to stop the post-response persistence from
   *  embedding the same bytes a second time under a second id — see
   *  `saveThreadAttachmentsFromMeta`. Absent means "nobody indexed it yet". */
  documentId?: string;
}

/** Mehr abgeleitete Tabellen je PDF bringen dem Codegen nur Rauschen. */
const MAX_PDF_TABLES = 5;

/**
 * Die Tabellen eines PDFs als eigene CSV-Anhänge (#6174): dadurch hängt
 * `tabelle_auswerten`, und der Browser bekommt über `/tabular-files` echte
 * Bytes für `df` — ohne sie wäre das Werkzeug montiert, könnte aber nichts
 * rechnen. Nicht in `turnMaterial`: der Text steht schon im PDF-Abschnitt.
 */
function pdfTableAttachments(
  pdfName: string,
  text: string,
  requestId: string
): ProcessedAttachmentMeta[] {
  const tables = extractPdfTables(text)
    .sort((a, b) => b.rows.length - a.rows.length)
    .slice(0, MAX_PDF_TABLES);
  return tables.map((table, i) => {
    const csv = tableToCsv(table);
    const bytes = Buffer.from(csv, 'utf-8');
    const name = pdfTableFileName(pdfName, i, tables.length);
    log.info(
      `[${requestId}] Table from ${pdfName}: ${name}, ${table.header.length} columns, ${table.rows.length} rows`
    );
    return {
      name,
      mimeType: 'text/csv',
      sizeBytes: bytes.length,
      isImage: false,
      extractedText: csv,
      ...(bytes.length <= MAX_TABULAR_BYTES_PERSISTED && { fileData: bytes.toString('base64') }),
    };
  });
}

function fileItem(
  attachment: { name: string; type: string },
  heading: string,
  text: string
): TurnMaterialItem {
  return {
    kind: isPastedTextAttachment(attachment.name, attachment.type) ? 'paste' : 'upload',
    name: attachment.name,
    heading,
    text,
  };
}

/**
 * Process attachments: separate images from documents, extract text from documents.
 */
export async function processAttachments(
  attachments: ProcessedAttachment[] | undefined,
  requestId: string
): Promise<{
  /** `turnMaterial` gerendert; leer ohne Dokument. */
  attachmentContext: string;
  turnMaterial: TurnMaterialItem[];
  imageAttachments: ImageAttachment[];
  processedMeta: ProcessedAttachmentMeta[];
  /** Dieses Turns Kandidaten für die PDF-Formularwerkzeuge (`streamContext` →
   *  `pdfFormAttachments`): nur PDFs, deren AcroForm-Prüfung Felder gefunden
   *  hat. Am Ort des Urteils gebaut — gleiches Objekt wie die Prüfung —, damit
   *  keine zweite Liste per Name oder Position gepaart werden muss (beides über
   *  Namenskollisionen bzw. das client-gesendete `isImage`-Flag angreifbar,
   *  Review auf #2862). Bewusst OHNE den Grössendeckel der Persistenz: ein
   *  übergrosses Formular ist in DIESEM Turn ausfüllbar, die Bytes liegen im
   *  Request. NICHT nach Redis persistieren (Multi-MB base64) — siehe
   *  pipelineStateStore. */
  pdfFormCandidates: Array<{ name: string; data: string }>;
}> {
  if (!attachments || attachments.length === 0) {
    return {
      attachmentContext: '',
      turnMaterial: [],
      imageAttachments: [],
      processedMeta: [],
      pdfFormCandidates: [],
    };
  }

  const imageAttachments: ImageAttachment[] = [];
  const turnMaterial: TurnMaterialItem[] = [];
  const processedMeta: ProcessedAttachmentMeta[] = [];
  const pdfFormCandidates: Array<{ name: string; data: string }> = [];

  for (const attachment of attachments) {
    if (IMAGE_MIME_TYPES.has(attachment.type)) {
      imageAttachments.push({
        name: attachment.name,
        type: attachment.type,
        data: attachment.data,
      });
      processedMeta.push({
        name: attachment.name,
        mimeType: attachment.type,
        sizeBytes: attachment.size,
        isImage: true,
        extractedText: null,
        imageData: attachment.data,
        ...(Math.floor((attachment.data.length * 3) / 4) <= MAX_IMAGE_BYTES_PERSISTED && {
          fileData: attachment.data,
        }),
      });
      log.info(`[${requestId}] Added image attachment (name: ${attachment.name.length} chars)`);
    } else {
      // Keep the raw bytes of tabular files so the pandas interpreter survives a
      // reload (rehydrated server-side). Non-tabular docs only need their text.
      // Cap the stored bytes so a huge sheet can't bloat the row — larger files
      // still get full-text context, just no reload-compute.
      const rawBytes = Math.floor((attachment.data.length * 3) / 4);
      const isTabular = isTabularAttachment(attachment.name, attachment.type);
      // The AcroForm probe runs for EVERY PDF, not only the persistable ones:
      // a positive verdict makes this attachment a form-tool candidate for THIS
      // turn (#2835). Storage (see MAX_PDF_BYTES_PERSISTED) additionally
      // applies the size cap, so fill_pdf_form can reach the document on later
      // turns.
      const pdfIsFillable =
        !isTabular &&
        attachment.type === 'application/pdf' &&
        (await isFillablePdf(Buffer.from(attachment.data, 'base64')));
      if (pdfIsFillable) {
        pdfFormCandidates.push({ name: attachment.name, data: attachment.data });
      }
      const keepPdf = attachment.type === 'application/pdf' && rawBytes <= MAX_PDF_BYTES_PERSISTED;
      // Fillable means "a form AND its bytes are stored": the follow-up turns'
      // form tools read the bytes via getThreadPdfFiles. An oversized form is
      // fillable in THIS turn (pdfFormCandidates) but not afterwards.
      const pdfFillableStored = keepPdf && pdfIsFillable;
      const persistedData =
        (isTabular && rawBytes <= MAX_TABULAR_BYTES_PERSISTED) || keepPdf
          ? attachment.data
          : undefined;
      // Multi-sheet workbooks: the sheet map is read straight from the xlsx
      // zip (deterministic — OCR text extraction gives no guarantee the sheet
      // names survive) and prepended to the extracted text, so the pandas
      // codegen knows what `sheets['Name']` can address on every turn.
      const isXlsxAttachment =
        attachment.name.toLowerCase().endsWith('.xlsx') ||
        attachment.type.includes('spreadsheetml.sheet');
      const sheetNote = isXlsxAttachment
        ? describeWorkbookSheets(Buffer.from(attachment.data, 'base64'))
        : null;

      try {
        // Mit Seitenmarken: das Modell liest `## Seite N` im Volltext, und ein
        // grosser Anhang bekommt darüber `page_number` je Chunk. Die Chip-Vorschau
        // entfernt sie wieder (messagesController).
        const result = await ocrService.extractTextFromBase64(
          attachment.data,
          attachment.name,
          attachment.type,
          { pageMarkers: true }
        );

        // Page counts are only meaningful for PDFs — the OCR service reports a
        // hardcoded 1 for directly decoded text files, which would render a
        // misleading "1 Seite" on every .txt/.csv chip.
        const pageCount =
          attachment.type === 'application/pdf' && result.pageCount > 0
            ? result.pageCount
            : undefined;

        if (result.text && result.text.length > 0) {
          const text = sheetNote ? `${sheetNote}\n${result.text}` : result.text;
          // Label makes the inline full-text path distinguishable from a
          // vectorized doc's RAG chunks (see contextEnrichmentService's
          // SMALL_DOC_VECTORIZATION_THRESHOLD routing) — the model otherwise
          // can't tell whether it's seeing everything or an excerpt.
          turnMaterial.push(
            fileItem(attachment, materialSectionHeading(attachment.name, attachment.type), text)
          );
          processedMeta.push({
            name: attachment.name,
            mimeType: attachment.type,
            sizeBytes: attachment.size,
            isImage: false,
            extractedText: text,
            ...(pageCount != null && { pageCount }),
            ...(persistedData != null && { fileData: persistedData }),
            ...(pdfFillableStored && { pdfFillable: true }),
          });
          log.info(
            `[${requestId}] Extracted ${result.text.length} chars from attachment (name: ${attachment.name.length} chars)`
          );
          if (attachment.type === 'application/pdf') {
            processedMeta.push(...pdfTableAttachments(attachment.name, result.text, requestId));
          }
        } else {
          // OCR succeeded but found nothing (e.g. a scan without a text layer).
          // Without this branch the file vanished from both the context and
          // processedMeta — so it was never even persisted.
          log.warn(
            `[${requestId}] No text extracted from attachment (name: ${attachment.name.length} chars)`
          );
          turnMaterial.push(fileItem(attachment, attachment.name, '[Kein Text erkannt]'));
          processedMeta.push({
            name: attachment.name,
            mimeType: attachment.type,
            sizeBytes: attachment.size,
            isImage: false,
            extractedText: null,
            ...(pageCount != null && { pageCount }),
            ...(persistedData != null && { fileData: persistedData }),
            ...(pdfFillableStored && { pdfFillable: true }),
          });
        }
      } catch (error) {
        log.error(
          `[${requestId}] Failed to extract text from attachment (name: ${attachment.name.length} chars):`,
          error
        );
        turnMaterial.push(
          fileItem(attachment, attachment.name, '[Fehler beim Extrahieren des Textes]')
        );
        processedMeta.push({
          name: attachment.name,
          mimeType: attachment.type,
          sizeBytes: attachment.size,
          isImage: false,
          extractedText: null,
          ...(persistedData != null && { fileData: persistedData }),
          ...(pdfFillableStored && { pdfFillable: true }),
        });
      }
    }
  }

  return {
    attachmentContext: renderTurnMaterial(turnMaterial) ?? '',
    turnMaterial,
    imageAttachments,
    processedMeta,
    pdfFormCandidates,
  };
}

/**
 * Inject image attachments into the last user message for vision model processing.
 */
export function injectImageAttachments(
  messages: ModelMessage[],
  imageAttachments: ImageAttachment[],
  requestId: string
): ModelMessage[] {
  if (imageAttachments.length === 0) return messages;

  log.info(`[${requestId}] Adding ${imageAttachments.length} images to message for vision model`);

  const result = [...messages];
  let lastUserIdx = -1;
  for (let i = result.length - 1; i >= 0; i--) {
    if (result[i].role === 'user') {
      lastUserIdx = i;
      break;
    }
  }

  if (lastUserIdx >= 0) {
    const lastUserMsg = result[lastUserIdx];
    const textContent =
      typeof lastUserMsg.content === 'string'
        ? lastUserMsg.content
        : Array.isArray(lastUserMsg.content)
          ? lastUserMsg.content
              .filter((p: { type: string; text?: string }) => p.type === 'text')
              .map((p: { type: string; text?: string }) => p.text)
              .join('')
          : '';

    const multimodalContent: Array<
      { type: 'text'; text: string } | { type: 'image'; image: string; mimeType?: string }
    > = [{ type: 'text' as const, text: textContent }];

    for (const img of imageAttachments) {
      multimodalContent.push({
        type: 'image' as const,
        image: Buffer.from(img.data, 'base64').toString('base64'),
        mimeType: img.type,
      });
    }

    result[lastUserIdx] = {
      role: 'user',
      content: multimodalContent,
    };
  }

  return result;
}
