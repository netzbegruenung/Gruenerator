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
import { createLogger } from '../../../utils/logger.js';

const log = createLogger('PdfFieldFill');

const FIELDS_HEADING = '## Formularfelder';
const CONTEXT_CHAR_CAP = 24_000;
const MAX_OPS = 200;

export interface PdfFieldLine {
  id: string;
  label: string;
  kind: string;
  value: string;
}

/** The field lines of the `## Formularfelder` section; other sections are ignored. */
export function parsePdfFieldLines(markdown: string): PdfFieldLine[] {
  const start = markdown.indexOf(FIELDS_HEADING);
  if (start === -1) return [];
  const lines: PdfFieldLine[] = [];
  for (const raw of markdown.slice(start + FIELDS_HEADING.length).split('\n')) {
    if (raw.startsWith('## ')) break;
    if (!raw.startsWith('- ')) continue;
    const parts = raw.slice(2).split('|');
    if (parts.length < 3) continue;
    const [id, label, kind, ...rest] = parts.map((p) => p.trim());
    if (!id) continue;
    lines.push({ id, label, kind, value: rest.join('|').trim() });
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
  const known = new Set(fields.map((f) => f.id));
  const referenceSection = input.referenceContent
    ? `\n\nREFERENZMATERIAL:\n${input.referenceContent}`
    : '';
  const system = `${SYSTEM_PROMPT}\n\nAKTUELLES PDF:\n${input.pdfContext.slice(0, CONTEXT_CHAR_CAP)}${referenceSection}`;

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
