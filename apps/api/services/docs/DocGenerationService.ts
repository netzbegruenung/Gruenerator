import { type CreationOrigin } from '@gruenerator/contracts';

import { CURRENT_PRODUCT } from '../../config/product.js';
import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { COLLAB_SUBTYPES } from '../../routes/docs/constants.js';
import { createLogger } from '../../utils/logger.js';

import { ensureHtml } from './contentNormalization.js';
import { seedYjsStateSafe } from './seedYjsState.js';

const log = createLogger('DocGeneration');

// Subtypes the HTML document generator may pick — excludes kinds whose
// content is not BlockNote HTML (boards/sheets/presentations seed their own
// Y.Doc layouts).
const DOC_SUBTYPES = COLLAB_SUBTYPES.filter(
  (s) => s !== 'boards' && s !== 'sheets' && s !== 'presentations' && s !== 'video'
);

export const DOCUMENT_GENERATION_PROMPT = `Du bist ein Dokument-Assistent ${CURRENT_PRODUCT.partyMembership ? 'für die Grünen' : 'für Vereine, Verbände und gemeinnützige Organisationen'}. Erstelle ein vollständiges Dokument basierend auf der Beschreibung.

Antworte NUR mit einem JSON-Objekt in exakt diesem Format:
{
  "title": "Passender Dokumenttitel",
  "subtype": "blank",
  "content": "<h1>Titel</h1><p>Inhalt...</p>"
}

Regeln:
- subtype muss einer dieser Werte sein: ${DOC_SUBTYPES.join(', ')}
- Wähle den passenden subtype basierend auf der Beschreibung
- content muss valides HTML sein, geeignet für einen Texteditor
- Erlaubte HTML-Tags: h1, h2, h3, p, ul, ol, li, blockquote, strong, em, hr, br, input
- Beginne das Dokument IMMER mit einer Überschrift als <h1> (z. B. die Schlagzeile einer Pressemitteilung). Verwende NIEMALS fettgedruckten Text (<strong>) als Ersatz für eine Überschrift
- Für Checklisten/Todo-Listen verwende IMMER: <ul><li><input type='checkbox'>Aufgabe</li></ul>
- HTML-Attribute IMMER in einfachen Anführungszeichen: ein doppeltes beendet den JSON-String und schneidet das Dokument ab
- Erstelle realistische, vollständige Platzhalterinhalte (Musterstadt, Maxi Mustermensch, etc.)
- Schreibe auf Deutsch mit geschlechtergerechter Sprache (Genderstern *)
${CURRENT_PRODUCT.partyMembership ? '- Orientiere dich inhaltlich an den Themen und Werten der Grünen' : '- Bleib bei dem, was die Beschreibung sagt: keine Werte, Positionen oder Schwerpunkte ergänzen, die dort nicht stehen'}
- Kein Markdown, keine Erklärung, NUR das JSON-Objekt`;

export interface GeneratedDocument {
  title: string;
  subtype: string;
  content: string;
}

/**
 * Schema for the forced tool call. `content` is the HTML body, so there is no
 * deep structure to constrain — what matters is that it is PRESENT: an empty
 * content is the parser's failure signal and used to yield a blank document
 * reported as a success.
 */
export const DOCUMENT_TOOL_SCHEMA: Record<string, unknown> = {
  type: 'object',
  required: ['title', 'subtype', 'content'],
  additionalProperties: true,
  properties: {
    title: { type: 'string', description: 'Dokumenttitel' },
    subtype: { type: 'string', enum: [...DOC_SUBTYPES] },
    content: {
      type: 'string',
      minLength: 1,
      description:
        'Vollständiges Dokument als HTML (h1, h2, h3, p, ul, ol, li, blockquote, strong, em, hr, br, input), beginnend mit <h1>',
    },
  },
};

export interface CreatedDocument {
  id: string;
  title: string;
  content: string;
  created_by: string;
  document_subtype: string;
  [key: string]: unknown;
}

/**
 * Parse AI-generated document structure from JSON response.
 * Tries direct parse first, falls back to regex extraction.
 */
interface ParsedDocumentResponse {
  title?: unknown;
  subtype?: unknown;
  content?: unknown;
}

/**
 * Deliberately lenient: partial objects are normalized rather than rejected.
 * An empty `content` is therefore the FAILURE SIGNAL — callers must check it and
 * report an error instead of creating the document. Creating a document from an
 * empty parse produced a blank artifact with a success message.
 */
export function parseDocumentResponse(aiContent: string): GeneratedDocument {
  try {
    let parsed: ParsedDocumentResponse;
    try {
      parsed = JSON.parse(aiContent.trim()) as ParsedDocumentResponse;
    } catch {
      const jsonMatch = aiContent.match(/\{[\s\S]*\}/);
      parsed = JSON.parse(jsonMatch?.[0] || '{}') as ParsedDocumentResponse;
    }
    return {
      title: typeof parsed.title === 'string' ? parsed.title : 'Neues Dokument',
      subtype:
        typeof parsed.subtype === 'string' && DOC_SUBTYPES.includes(parsed.subtype)
          ? parsed.subtype
          : 'blank',
      content: typeof parsed.content === 'string' ? parsed.content : '',
    };
  } catch {
    log.warn('Failed to parse AI document response');
    return { title: 'Neues Dokument', subtype: 'blank', content: '' };
  }
}

/**
 * Create a document in the database with optional content.
 * Reusable from controllers and chat tools.
 */
/** The subtypes a generated text document may carry (see DOC_SUBTYPES). */
export const GENERATED_DOC_SUBTYPES: readonly string[] = DOC_SUBTYPES;

export async function createDocumentWithContent(
  title: string,
  content: string,
  subtype: string,
  userId: string,
  /** Who asked for it; the admin statistics count `chat`/`job` apart (#6357). */
  createdVia: CreationOrigin
): Promise<CreatedDocument> {
  const db = getPostgresInstance();
  const htmlContent = ensureHtml(content);
  // Last line before the DB check constraint. Callers pass subtypes that came
  // from an LLM — the generator's own (validated) or the classifier's
  // `subtypeOverride`, which bypasses that validation. An invalid value here
  // would abort the INSERT; falling back keeps the document, and the warning
  // names the caller so the real source gets fixed.
  if (!DOC_SUBTYPES.includes(subtype)) {
    log.warn(
      `Invalid document subtype "${subtype}" — falling back to "blank". Valid: ${DOC_SUBTYPES.join(', ')}`
    );
    subtype = 'blank';
  }
  const result = await db.query(
    `INSERT INTO collaborative_documents
      (title, content, created_by, last_edited_by, document_subtype, permissions, is_public, created_via)
     VALUES ($1, $2, $3, $3, $4, $5, false, $6)
     RETURNING *`,
    [
      title,
      htmlContent,
      userId,
      subtype,
      JSON.stringify({ [userId]: { level: 'owner', granted_at: new Date().toISOString() } }),
      createdVia,
    ]
  );
  const doc = (result as CreatedDocument[])[0];
  await seedYjsStateSafe(doc.id, htmlContent, 'DocGeneration');
  return doc;
}
