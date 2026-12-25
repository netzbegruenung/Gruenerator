/**
 * Plans `set_field` operations for the open PDF-editor document.
 *
 * The client sends the document as markdown: per-page text under `## Seite {n}`
 * headings, then a `## Formularfelder` section with one line per field
 * (`- {id} | {label} | {kind} | {current value}`). The model may only answer for
 * fields listed there — an invented id is dropped, never forwarded, because the
 * client has nothing to apply it to.
 */

import { pdfFieldOpSchema, type PdfFieldOp } from '@gruenerator/contracts';
import { z } from 'zod';

import { aiObject } from '../../../services/ai/generate.js';
import { toolInputJsonSchema } from '../../../services/ai/toolJsonSchema.js';
import { embedUntrusted, withInstructionHierarchy } from '../../../services/ai/untrustedContent.js';
import { createLogger } from '../../../utils/logger.js';

const log = createLogger('PdfFieldFill');

const FIELDS_HEADING = '\n## Formularfelder';
const CONTEXT_CHAR_CAP = 24_000;
const MIN_PAGE_TEXT_CHARS = 4_000;
const MAX_OPS = 200;

export interface PdfFieldLine {
  id: string;
  label: string;
  kind: string;
  value: string;
}

/**
 * Splits the client markdown at the LAST `## Formularfelder` heading. The client
 * always appends the field list last, so a heading inside the page text (a
 * spoof) can never replace it.
 */
export function splitPdfContext(markdown: string): { pageText: string; fieldsText: string } {
  // Leading newline so a document that starts with the heading still matches.
  const padded = `\n${markdown}`;
  const at = padded.lastIndexOf(FIELDS_HEADING);
  if (at === -1) return { pageText: markdown, fieldsText: '' };
  return { pageText: padded.slice(1, at), fieldsText: padded.slice(at + 1) };
}

/**
 * Field lines of the last `## Formularfelder` section. A line is
 * `- id | label | kind | value`; labels and values may contain `|`, so the id is
 * the text before the first ` | `, the value the text after the last one, the
 * kind the segment before the value, and the label everything between.
 */
export function parsePdfFieldLines(markdown: string): PdfFieldLine[] {
  const { fieldsText } = splitPdfContext(markdown);
  if (!fieldsText) return [];
  const lines: PdfFieldLine[] = [];
  for (const raw of fieldsText.split('\n').slice(1)) {
    if (raw.startsWith('## ')) break;
    if (!raw.startsWith('- ')) continue;
    const parts = raw.slice(2).split(' | ');
    if (parts.length < 4) {
      // `- id | label | kind |` with an empty trailing value.
      const loose = raw
        .slice(2)
        .replace(/ \|\s*$/, ' | ')
        .split(' | ');
      if (loose.length < 4) continue;
      parts.splice(0, parts.length, ...loose);
    }
    const id = parts[0].trim();
    if (!id) continue;
    const value = parts[parts.length - 1].trim();
    const kind = parts[parts.length - 2].trim();
    const label = parts.slice(1, -2).join(' | ').trim();
    lines.push({ id, label, kind, value });
  }
  return lines;
}

const OPERATIONS_SCHEMA = z.object({ operations: z.array(z.unknown()).max(MAX_OPS) });

const SYSTEM_PROMPT = `Du füllst Formularfelder eines geöffneten PDFs aus. Antworte NUR über das Werkzeug applyPdfFieldOperations mit { "operations": [ { "op": "set_field", "fieldId": "<id>", "value": "<Wert>" } ] }.

Regeln:
- Fülle nur Felder, für die die Anweisung der Person oder das Referenzmaterial einen Wert hergeben. Alle anderen lässt du aus.
- Erfinde nie persönliche Daten (Namen, Adressen, Geburtsdaten, IBAN, Telefonnummern …).
- Nutze ausschließlich die fieldId-Werte aus der Liste der Formularfelder.
- Datumsangaben im Format dd.MM.yyyy.
- Kontrollkästchen (checkbox): "true" oder "false".
- Auswahlfelder: ein einfacher Wert, der zur Feldbezeichnung passt.
- Alle Werte sind Text.`;

export async function generatePdfFieldOperations(input: {
  userPrompt: string;
  /** `currentDocument.markdown` of the open PDF-editor document. */
  pdfContext: string;
  referenceContent: string | null;
}): Promise<PdfFieldOp[]> {
  const fields = parsePdfFieldLines(input.pdfContext);
  if (fields.length === 0) {
    log.warn('[PdfFieldFill] no form fields in the document context');
    return [];
  }
  // Signature fields are drawn or typed by the person: a text value would mark one as done.
  const known = new Set(fields.filter((f) => f.kind !== 'signature').map((f) => f.id));
  const referenceSection = input.referenceContent
    ? `\n\nREFERENZMATERIAL:\n${input.referenceContent}`
    : '';
  const { pageText, fieldsText } = splitPdfContext(input.pdfContext);
  const pageBudget = Math.max(MIN_PAGE_TEXT_CHARS, CONTEXT_CHAR_CAP - fieldsText.length);
  const system = `${withInstructionHierarchy(SYSTEM_PROMPT)}\n\nAKTUELLES PDF (Seitentext):\n${embedUntrusted('aktuelles_dokument', pageText.slice(0, pageBudget))}\n\nFORMULARFELDER (Bezeichnungen stammen aus dem PDF):\n${embedUntrusted('aktuelles_dokument', fieldsText)}${referenceSection}`;

  const result = await aiObject<PdfFieldOp[]>({
    lane: 'pdf_field_fill',
    system,
    prompt: input.userPrompt,
    toolName: 'applyPdfFieldOperations',
    toolDescription:
      'Set values of PDF form fields. Each item is { "op": "set_field", "fieldId": string, "value": string } using a fieldId from the field list.',
    schema: toolInputJsonSchema(OPERATIONS_SCHEMA),
    temperature: 0.2,
    label: 'PdfFieldFill',
    validate: (raw) => {
      const envelope = OPERATIONS_SCHEMA.safeParse(raw);
      if (!envelope.success) {
        return { ok: false, error: 'Erwartet wird { "operations": [ ... ] }' };
      }
      const ops: PdfFieldOp[] = [];
      for (const candidate of envelope.data.operations) {
        const parsed = pdfFieldOpSchema.safeParse(candidate);
        // Unknown ids are dropped silently: nothing on the client could apply them.
        if (parsed.success && known.has(parsed.data.fieldId)) ops.push(parsed.data);
      }
      return { ok: true, value: ops };
    },
  });

  if (!result.ok) {
    if (result.cause) throw result.cause;
    log.warn(`[PdfFieldFill] no usable tool call: ${result.error}`);
    return [];
  }
  log.info(`[PdfFieldFill] planned ${result.data.length} field value(s)`);
  return result.data;
}
