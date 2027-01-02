/**
 * Artifact generation cores — pure generation, no stream ownership.
 *
 * Extracted from intentExecutionService so the per-kind descriptor table
 * (artifactKinds.ts) can reference them without an import cycle. Each core
 * runs the model through `aiObject`, validates, writes the artifact and
 * returns a descriptor — or null when the model produced nothing usable. NO
 * SSE, NO persistence, NO turn ownership: those live in runCreateTurn for the
 * single-pass path and in the loop's fat tools for the compound path, which is
 * exactly why both can share these.
 */

import { CURRENT_PRODUCT } from '../../../config/product.js';
import { ensureHtml } from '../../../services/docs/contentNormalization.js';
import {
  extractLocaleFromRequest,
  type RequestWithLocale,
} from '../../../services/localization/index.js';
import { createLogger } from '../../../utils/logger.js';

import type {
  ChatGraphState,
  CreatedDocument,
  SearchResult,
} from '../../../agents/langgraph/ChatGraph/types.js';
import type { CreatePdfResult } from '../../../services/pdf/PdfGenerationService.js';
import type { SheetStructure } from '../../../services/sheets/SheetGenerationService.js';
import type { ExplainableSource } from '@gruenerator/contracts';

const log = createLogger('ChatGraphController');

/**
 * Thrown by an `ArtifactSpec.generate` when the refusal has a sentence of its
 * own the person should read (an exhausted budget) instead of the spec's
 * generic `errorText`. Lives here rather than in createTurn.ts so the
 * descriptor table can throw it without importing the persistence layer.
 */
export class CreateRefusedError extends Error {}

/**
 * Resolve the author name for quote sharepics / PDF letterheads from the user's
 * profile. Returns an empty string when no userId or display name is available
 * — the artifact then renders without an author line instead of failing.
 */
export async function resolveSharepicAuthorName(userId?: string): Promise<string> {
  if (!userId) return '';
  try {
    const { getProfileService } = await import('../../../services/user/ProfileService.js');
    const profile = await getProfileService().getProfileById(userId);
    return profile?.display_name?.trim() || '';
  } catch (err) {
    log.warn(`[ChatGraph] Could not resolve sharepic author name: ${err}`);
    return '';
  }
}

/**
 * Loop-safe document generation core (presentation / sheet / text doc). Pure
 * generation: runs the AI worker pool, parses the structure and creates the
 * collaborative document — NO SSE, NO persistence, NO stream ownership. Shared
 * by the turn-owning handlers (which wrap it with
 * response_start/done/createMessage) AND the compound loop fat tools (which emit
 * `document_created` + hand the card back to the model). Returns null when the
 * model produced no parseable structure; the turn-owning handlers then report a
 * templated error via `failCreation` (never a fall-through to the responder),
 * the loop surfaces it as a tool failure.
 */
export interface PdfGenerationOptions {
  /** Steers the layout; the generation model may still upgrade to a letter. */
  documentKind?: 'document' | 'letter' | 'form';
  sender?: { name?: string | null; organization?: string | null; address?: string | null } | null;
  userLocale?: 'de-DE' | 'de-AT';
}

const PDF_LETTER_RE =
  /\b(briefkopf|anschreiben|brief(e|es|s)?|einladungsschreiben|offiziell\w*\s+schreiben)\b/i;
const PDF_FORM_RE =
  /\b(formular\w*|antragsformular|anmeldeformular|fragebogen|ausf(ü|ue)llbar\w*|zum\s+ausf(ü|ue)llen|eintragungsliste|anmeldebogen|beitrittserkl(ä|ae)rung)\b/i;

/**
 * Which layout the user asked for. Deliberately narrow — bare "schreiben" is
 * almost always the verb, and the generation model still upgrades a document to
 * a letter when it fills in recipient/salutation.
 */
export function pdfKindFromText(text: string): 'document' | 'letter' | 'form' {
  if (PDF_FORM_RE.test(text)) return 'form';
  if (PDF_LETTER_RE.test(text)) return 'letter';
  return 'document';
}

/**
 * Was this generation written off while it was still running?
 *
 * The loop's per-call timeout abandons a call, it does not cancel it (see
 * `wrapTools`). Generation is the one place where that difference is visible to
 * the user: the abandoned call would finish, write a document and push an
 * artifact card into a turn that had already reported failure — and, because the
 * loop then force-starts a replacement, leave two documents behind for one ask.
 *
 * Checked at the LAST possible moment, right where `onCommit` sits: everything
 * before it is a read, everything after it is a write. Nothing is created, so
 * there is nothing to roll back.
 */
function abandonedBeforeCommit(signal: AbortSignal | undefined, what: string): boolean {
  if (signal?.aborted !== true) return false;
  log.warn(`[ChatGraph] ${what} abandoned before commit (per-call timeout) — not writing`);
  return true;
}

/**
 * The thread image in a generated document: under the first heading, else at
 * the top. Set here, not by the model — it cannot see the image and would
 * invent an address. The editor reads `<img>` as an image block.
 */
export function withLeadImage(content: string, url: string): string {
  const html = ensureHtml(content);
  const img = `<img src="${escapeHtmlAttr(url)}" alt="KI-generiertes Bild">`;
  const heading = html.match(/<\/h[1-3]>/i);
  if (!heading || heading.index == null) return `${img}${html}`;
  const at = heading.index + heading[0].length;
  return `${html.slice(0, at)}${img}${html.slice(at)}`;
}

const escapeHtmlAttr = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * PDF generation has its own entry point rather than a `runDocGeneration`
 * branch: it produces a finished file plus a verification report, not a
 * collaborative document, so the return shape genuinely differs.
 */
export async function runPdfGeneration(opts: {
  userContent: string;
  req: Express.Request;
  userId: string;
  pdfOptions?: PdfGenerationOptions;
  onCommit?: () => void;
  /** See {@link abandonedBeforeCommit}. */
  abandoned?: AbortSignal;
}): Promise<CreatePdfResult | null> {
  const { userContent, userId, onCommit } = opts;
  const { PDF_GENERATION_PROMPT, validatePdfStructure, createPdfDocument } =
    await import('../../../services/pdf/PdfGenerationService.js');
  const { PDF_DOCUMENT_TOOL_SCHEMA } = await import('../../../services/pdf/pdfDocument.js');
  const { aiObject } = await import('../../../services/ai/generate.js');

  const pdfOptions = opts.pdfOptions ?? {};
  const directive =
    pdfOptions.documentKind === 'letter'
      ? 'Der Nutzer möchte ein offizielles Schreiben mit Briefkopf. Setze "kind":"letter" und fülle das "letter"-Objekt aus.\n\n'
      : pdfOptions.documentKind === 'form'
        ? 'Der Nutzer möchte ein ausfüllbares Formular. Setze "kind":"form" und baue passende field-Blöcke.\n\n'
        : '';

  // Shared by the first pass and the repair below, which differ only in their
  // user content, temperature and attempt budget.
  const pdfCall = {
    lane: 'doc_generation' as const,
    system: PDF_GENERATION_PROMPT,
    toolName: 'create_pdf_document',
    toolDescription: 'Erzeugt ein fertiges PDF-Dokument aus Titel und Inhaltsblöcken.',
    schema: PDF_DOCUMENT_TOOL_SCHEMA,
    validate: validatePdfStructure,
  };

  const generated = await aiObject({
    ...pdfCall,
    prompt: `${directive}${userContent}`,
    temperature: 0.5,
    label: 'pdf',
  });
  if (!generated.ok) {
    log.warn(`[ChatGraph] PDF generation returned no usable structure: ${generated.error}`);
    return null;
  }
  const structure = generated.data;
  if (abandonedBeforeCommit(opts.abandoned, 'PDF generation')) return null;
  onCommit?.();

  const isLetter = structure.kind === 'letter' || pdfOptions.documentKind === 'letter';

  // Der gespeicherte Briefkopf gilt auch hier. Das fehlte: der Chat-Pfad hat
  // nur den Profilnamen gesetzt, also stand auf einem per Chat erzeugten Brief
  // weder Organisation noch Anschrift — und die Versandoptionen aus den
  // Einstellungen griffen gar nicht.
  const { resolveLetterheadOptions } = await import('../../exports/letterheadSender.js');
  const letterhead = await resolveLetterheadOptions(userId);

  // Sender defaults to the profile display name so a letterhead never renders
  // an empty Absender block.
  let sender = pdfOptions.sender ?? letterhead.sender;
  if (isLetter && !sender?.name && !sender?.organization) {
    const profileName = await resolveSharepicAuthorName(userId);
    if (profileName) sender = { ...sender, name: profileName };
  }

  return createPdfDocument(structure, {
    userId,
    locale: pdfOptions.userLocale === 'de-AT' ? 'de-AT' : 'de-DE',
    sender,
    dispatchMode: letterhead.dispatchMode,
    returnLine: letterhead.returnLine,
    foldMarks: letterhead.foldMarks,
    stationery: letterhead.stationery,
    // Bounded self-repair, in the shape the (since removed) compute verifier
    // used: the self-check's findings go back to the model
    // once. `createPdfDocument` owns WHEN this is called (only for findings a
    // rewrite can fix) and whether the result is kept (only if it improved).
    regenerate: async (problems) => {
      const repaired = await aiObject({
        ...pdfCall,
        prompt:
          `${directive}${userContent}\n\n` +
          `Dein vorheriger Entwurf hatte diese Mängel:\n` +
          `${problems.map((p) => `- ${p}`).join('\n')}\n\n` +
          `Gib das VOLLSTÄNDIGE Dokument korrigiert erneut aus. Behalte Inhalt und ` +
          `Aussage bei; ändere nur, was zur Behebung nötig ist.`,
        // The first pass already spent its creativity; a repair is deterministic.
        temperature: 0,
        attempts: 1,
        label: 'pdf-repair',
      });
      return repaired.ok ? repaired.data : null;
    },
  });
}

/** Teilt das Ergebnis ins Team-Chat-Projekt; leer, wenn die Person nichts wissen muss. */
async function shareIntoTeamChat(
  opts: { threadId?: string | null; userId: string },
  documentId: string
): Promise<{ projectShareNote?: string }> {
  if (!opts.threadId) return {};
  const { shareCreatedIntoTeamChatProject } =
    await import('../../../services/groups/createInGroup.js');
  const outcome = await shareCreatedIntoTeamChatProject({
    threadId: opts.threadId,
    userId: opts.userId,
    documentId,
  });
  return outcome.status === 'private' ? { projectShareNote: outcome.note } : {};
}

/**
 * Eine Tabelle aus einer angehängten Datei — ohne Modell: die Zellen kommen aus
 * der Datei (`sheetFromFile`). Wie `runDocGeneration` landet sie im Projekt,
 * wenn der Chat ein Team-Chat ist.
 */
export async function createSheetFromFile(opts: {
  structure: SheetStructure;
  userId: string;
  threadId?: string | null;
}): Promise<CreatedDocument> {
  const { createSheetDocument } =
    await import('../../../services/sheets/SheetGenerationService.js');
  const doc = await createSheetDocument(opts.structure, opts.userId, 'chat');
  return {
    documentId: doc.id,
    title: doc.title,
    subtype: 'sheets',
    url: `/office/${doc.id}`,
    ...(await shareIntoTeamChat(opts, doc.id)),
  };
}

type DocGenerationOpts = Parameters<typeof generateDocArtifact>[0];

/**
 * Erzeugt Dokument, Tabelle oder Präsentation. Mit `threadId` landet das
 * Ergebnis im Projekt, wenn der Chat ein Team-Chat eines Projekts ist
 * (`shareCreatedIntoTeamChatProject`); ohne (MCP, Board-Agenten) bleibt es privat.
 */
export async function runDocGeneration(
  opts: DocGenerationOpts & { threadId?: string | null }
): Promise<CreatedDocument | null> {
  const created = await generateDocArtifact(opts);
  return created && { ...created, ...(await shareIntoTeamChat(opts, created.documentId)) };
}

async function generateDocArtifact(opts: {
  kind: 'presentation' | 'sheet' | 'document';
  userContent: string;
  req: Express.Request;
  userId: string;
  /** Invoked ONCE, after the model produced a parseable structure but BEFORE
   *  the DB write. The turn-owning handlers use it to open the stream at the
   *  original commit point (`response_start`) so a create failure still surfaces
   *  the in-stream error rather than falling through; the loop fat tool omits
   *  it (the loop owns the stream). */
  onCommit?: () => void;
  /** See {@link abandonedBeforeCommit}. */
  abandoned?: AbortSignal;
  /** kind 'document' only: subtype hint from the classifier. Validated before
   *  use — see below. */
  subtypeOverride?: string | null;
  /** kind 'document' only: prior exchange save_as_doc turns into a document. */
  conversationContext?: string;
  /** The thread image the turn means (Mediathek URL): a document carries it
   *  under its first heading, a deck on a Bildfolie. A sheet has no place for it. */
  image?: string | null;
}): Promise<CreatedDocument | null> {
  const { kind, userContent, req, userId, onCommit } = opts;
  const reqWithUser = req as Express.Request & {
    user?: { id?: string; locale?: string };
    sessionID?: string;
  };
  const { aiObject } = await import('../../../services/ai/generate.js');
  const { viaLaxParser, withContent } = await import('../../../services/ai/structuredParsing.js');

  if (kind === 'presentation' && !CURRENT_PRODUCT.partyMembership) {
    // The canvas layouts below are party CI; without a party the deck is a
    // reveal document in the neutral design.
    const {
      PRESENTATION_GENERATION_PROMPT,
      PRESENTATION_TOOL_SCHEMA,
      createPresentationDocument,
      findEmptySlides,
      parsePresentationStructure,
    } = await import('../../../services/presentations/PresentationGenerationService.js');
    const parse = viaLaxParser(parsePresentationStructure, 'title oder slides fehlen');
    const generated = await aiObject({
      lane: 'doc_generation',
      system: PRESENTATION_GENERATION_PROMPT,
      prompt: userContent,
      toolName: 'create_presentation',
      toolDescription: 'Erzeugt den Foliensatz (Titel, Folien mit Layout und Inhalt).',
      schema: PRESENTATION_TOOL_SCHEMA,
      validate: (raw) => {
        const parsed = parse(raw);
        const empty = parsed.ok ? findEmptySlides(parsed.value) : [];
        return empty.length === 0
          ? parsed
          : { ok: false as const, error: `Folien ohne Inhalt: ${empty.join(', ')}` };
      },
      temperature: 0.4,
      label: 'presentation',
    });
    if (!generated.ok) {
      log.warn(`[ChatGraph] Presentation generation failed: ${generated.error}`);
      return null;
    }
    if (abandonedBeforeCommit(opts.abandoned, 'Presentation generation')) return null;
    onCommit?.();
    const doc = await createPresentationDocument(generated.data, userId, 'chat');
    return {
      documentId: doc.id,
      title: doc.title,
      subtype: 'presentations',
      url: `/office/${doc.id}`,
    };
  }

  if (kind === 'presentation') {
    // Canvas deck (`slide-16-9`, subtype 'canvas'): the CD layouts, editable in
    // the studio. Legacy reveal decks stay readable and editable, but no path
    // creates them from here any more. A profile without a locale takes it from
    // the request header, so an Austrian user without a stamped profile still
    // gets the AT corporate design.
    const { generateCanvasDeck } =
      await import('../../../services/presentations/canvasDeckGeneration.js');
    const locale =
      (reqWithUser.user?.locale ?? extractLocaleFromRequest(req as RequestWithLocale)) === 'de-AT'
        ? 'de-AT'
        : 'de-DE';
    return generateCanvasDeck({
      prompt: userContent,
      userId,
      locale,
      ...(opts.image && { photo: opts.image }),
      ...(onCommit && { onCommit }),
      ...(opts.abandoned && { abandoned: opts.abandoned }),
    });
  }

  if (kind === 'sheet') {
    const { SHEET_GENERATION_PROMPT, SHEET_TOOL_SCHEMA, parseSheetStructure, createSheetDocument } =
      await import('../../../services/sheets/SheetGenerationService.js');
    const generated = await aiObject({
      lane: 'doc_generation',
      system: SHEET_GENERATION_PROMPT,
      prompt: userContent,
      toolName: 'create_sheet',
      toolDescription: 'Erzeugt die Tabellenstruktur (Blätter, Spalten, Zeilen).',
      schema: SHEET_TOOL_SCHEMA,
      validate: viaLaxParser(parseSheetStructure, 'title oder sheets fehlen'),
      temperature: 0.4,
      label: 'sheet',
    });
    if (!generated.ok) {
      log.warn(`[ChatGraph] Sheet generation failed: ${generated.error}`);
      return null;
    }
    if (abandonedBeforeCommit(opts.abandoned, 'Sheet generation')) return null;
    onCommit?.();
    const doc = await createSheetDocument(generated.data, userId, 'chat');
    return { documentId: doc.id, title: doc.title, subtype: 'sheets', url: `/office/${doc.id}` };
  }

  // kind === 'document' — a free-form text document (DocGenerationService picks
  // the subtype). Unlike the turn-owning generateAndCreateDocument, the loop
  // core returns null on a generation failure instead of writing a blank doc:
  // an empty doc from a researched compound turn is worse than a tool error the
  // model can explain.
  const {
    DOCUMENT_GENERATION_PROMPT,
    DOCUMENT_TOOL_SCHEMA,
    GENERATED_DOC_SUBTYPES,
    parseDocumentResponse,
    createDocumentWithContent,
  } = await import('../../../services/docs/DocGenerationService.js');

  const subtypeOverride = opts.subtypeOverride ?? null;
  const subtypeHint = subtypeOverride ? `\nVerwende subtype: "${subtypeOverride}".` : '';
  const userMessage = opts.conversationContext
    ? `Konversationskontext:\n${opts.conversationContext}\n\nAktuelle Anfrage: ${userContent}`
    : userContent;

  const generated = await aiObject({
    lane: 'doc_generation',
    system: DOCUMENT_GENERATION_PROMPT + subtypeHint,
    prompt: userMessage,
    toolName: 'create_document',
    toolDescription: 'Erzeugt das Dokument als HTML mit Titel und subtype.',
    schema: DOCUMENT_TOOL_SCHEMA,
    validate: viaLaxParser(withContent(parseDocumentResponse), 'content fehlt oder ist leer'),
    temperature: 0.7,
    label: 'document',
  });
  if (!generated.ok) {
    log.warn(`[ChatGraph] Document generation failed: ${generated.error}`);
    return null;
  }
  const parsed = generated.data;
  if (abandonedBeforeCommit(opts.abandoned, 'Document generation')) return null;
  onCommit?.();

  // The override wins over the generator's own (validated) subtype, so it must
  // be validated too — it originates from the classifier, which can hallucinate
  // a plausible-but-invalid value. An unknown override is dropped rather than
  // used, leaving the generator's choice in place.
  const overrideIsValid =
    subtypeOverride != null && GENERATED_DOC_SUBTYPES.includes(subtypeOverride);
  if (subtypeOverride && !overrideIsValid) {
    log.warn(`[ChatGraph] Ignoring invalid document subtype override "${subtypeOverride}"`);
  }
  const subtype = overrideIsValid ? subtypeOverride : parsed.subtype;

  const content = opts.image ? withLeadImage(parsed.content, opts.image) : parsed.content;
  const doc = await createDocumentWithContent(parsed.title, content, subtype, userId, 'chat');
  return {
    documentId: doc.id,
    title: parsed.title,
    subtype,
    url: `/office/${doc.id}`,
  };
}

export interface CreatedBoard {
  boardId: string;
  title: string;
  /** Post-processed board structure — carried in the loop's `done` event so the
   *  boards UI renders it live (boards have no `document_created`/card path). */
  boardGeneratedStructure: unknown;
  /** Column names and card count for the confirmation text. Carried here so the
   *  turn handler can delegate generation instead of re-running it inline just
   *  to keep hold of the raw structure. */
  columnNames: string[];
  cardCount: number;
  /** See `CreatedDocument.projectShareNote`. */
  projectShareNote?: string;
}

/**
 * Loop-safe board generation core, extracted from `handleBoardCreation`. Pure:
 * generates + creates the board row, returns the descriptor (incl. the
 * post-processed structure the UI needs). NO SSE/stream ownership. Returns null
 * when the model produced no parseable board structure.
 */
type BoardGenerationOpts = Parameters<typeof generateBoardArtifact>[0];

/** Erzeugt ein Board; mit `threadId` wie {@link runDocGeneration} im Team-Chat ins Projekt. */
export async function runBoardGeneration(
  opts: BoardGenerationOpts & { threadId?: string | null }
): Promise<CreatedBoard | null> {
  const created = await generateBoardArtifact(opts);
  return created && { ...created, ...(await shareIntoTeamChat(opts, created.boardId)) };
}

async function generateBoardArtifact(opts: {
  userContent: string;
  req: Express.Request;
  userId: string;
  /** Invoked ONCE after a parseable structure but BEFORE the DB write — same
   *  commit point as runDocGeneration/runPdfGeneration, so the turn handler can
   *  open the stream there instead of eagerly. */
  onCommit?: () => void;
  /** See {@link abandonedBeforeCommit}. */
  abandoned?: AbortSignal;
}): Promise<CreatedBoard | null> {
  const { userContent, userId, onCommit } = opts;
  const {
    BOARD_GENERATION_PROMPT,
    BOARD_TOOL_SCHEMA,
    createBoardDocument,
    parseBoardStructure,
    postProcessBoardStructure,
    removeNewBoardDocument,
    seedNewBoardStructure,
  } = await import('../../../services/boards/BoardService.js');
  const { aiObject } = await import('../../../services/ai/generate.js');
  const { viaLaxParser } = await import('../../../services/ai/structuredParsing.js');

  const generated = await aiObject({
    lane: 'board_generation',
    system: BOARD_GENERATION_PROMPT,
    prompt: userContent,
    toolName: 'create_board',
    toolDescription: 'Erzeugt die Board-Struktur aus Spalten und Aufgabenkarten.',
    schema: BOARD_TOOL_SCHEMA,
    validate: viaLaxParser(parseBoardStructure, 'statusOptions oder rows fehlen'),
    temperature: 0.7,
    label: 'board',
  });
  if (!generated.ok) {
    log.warn(`[ChatGraph] Board generation failed: ${generated.error}`);
    return null;
  }
  const structure = generated.data;
  if (abandonedBeforeCommit(opts.abandoned, 'Board generation')) return null;
  onCommit?.();
  const { id, title } = await createBoardDocument(structure.title || 'Neues Board', userId, {
    createdVia: 'chat',
  });
  const boardGeneratedStructure = postProcessBoardStructure(structure, userId);
  // The cards go into the board itself: MCP and the app have no web client that
  // would seed them from `boardGeneratedStructure` on first open.
  try {
    await seedNewBoardStructure(id, boardGeneratedStructure);
  } catch (err) {
    await removeNewBoardDocument(id).catch((cleanupErr: unknown) => {
      log.warn(`[ChatGraph] Could not remove unseeded board ${id}: ${cleanupErr}`);
    });
    throw err;
  }
  return {
    boardId: id,
    title,
    boardGeneratedStructure,
    columnNames: structure.statusOptions.map((c: { name: string }) => c.name),
    cardCount: structure.rows.length,
  };
}

/** presentation/sheet subtypes route the sticky pointer to their own kind. */
export function documentContextKind(
  subtype: string
): 'presentation' | 'sheet' | 'pdf' | 'explainable' | 'document' {
  // A canvas deck (`canvasDeckGeneration`) is stored as subtype 'canvas'.
  if (subtype.startsWith('presentation') || subtype === 'canvas') return 'presentation';
  if (subtype.startsWith('sheet')) return 'sheet';
  // 'pdf' and 'explainable' before the 'document' default: their ref is an
  // asset file name or an explainable id, not a collaborative-document UUID,
  // so no doc-edit gate may dereference it.
  if (subtype.startsWith('pdf')) return 'pdf';
  if (subtype === 'explainable') return 'explainable';
  return 'document';
}

/**
 * The source list an explainable stores, numbered exactly as
 * `renderSourceLines` numbered the brief: results without content are skipped
 * there, so they must be skipped here, or every `[n]` in the text would point
 * one source too far.
 */
export function explainableSourcesFromResults(results: SearchResult[]): ExplainableSource[] {
  return results
    .filter((r) => (r.content ?? '').trim())
    .map((r, i) => ({
      index: i + 1,
      title: r.title || r.url || `Quelle ${i + 1}`,
      url: r.url || null,
    }));
}

export type ExplainableGenerationOutcome =
  | { ok: true; document: CreatedDocument; imageCount: number }
  | {
      ok: false;
      code: 'budget_exhausted' | 'budget_unavailable' | 'generation_failed';
      message: string;
    };

/**
 * Explainable generation. Unlike the other cores the write is not ours:
 * `createExplainable` generates and persists in one call (text synchronously,
 * the illustrations later in a worker), so there is no point between "usable
 * structure" and "write" to put `onCommit`. It fires before the call instead —
 * the stream then shows progress during the 10–20 s of text generation, and a
 * failure still surfaces in-stream because the create turn owns it either way.
 *
 * Returns null only when the loop abandoned the call before it started.
 */
export async function runExplainableGeneration(opts: {
  brief: string;
  sources: ExplainableSource[];
  userId: string;
  threadId: string | null;
  locale: 'de-DE' | 'de-AT';
  onCommit?: () => void;
  /** See {@link abandonedBeforeCommit}. */
  abandoned?: AbortSignal;
}): Promise<ExplainableGenerationOutcome | null> {
  if (abandonedBeforeCommit(opts.abandoned, 'Explainable generation')) return null;
  opts.onCommit?.();
  const { createExplainable } = await import('../../../services/explainables/createExplainable.js');
  const result = await createExplainable({
    userId: opts.userId,
    brief: opts.brief,
    sources: opts.sources,
    threadId: opts.threadId,
    sourceMessageId: null,
    locale: opts.locale,
  });
  if (!result.ok) {
    log.warn(`[ChatGraph] Explainable generation failed (${result.code}): ${result.message}`);
    return { ok: false, code: result.code, message: result.message };
  }
  return {
    ok: true,
    document: {
      documentId: result.id,
      title: result.title,
      subtype: 'explainable',
      url: result.url,
    },
    imageCount: result.imageCount,
  };
}

/**
 * The German sentence for a refused explainable. Budget exhaustion is the one
 * failure a person can act on (wait, or ask without pictures), so it is named.
 */
/** Budget refusals carry the tree-budget sentence with the real numbers. */
export function explainableRefusalText(
  outcome: Extract<ExplainableGenerationOutcome, { ok: false }>
): string {
  return outcome.code === 'budget_exhausted'
    ? outcome.message
    : explainableFailureText(outcome.code);
}

export function explainableFailureText(
  code: Extract<ExplainableGenerationOutcome, { ok: false }>['code']
): string {
  return code === 'budget_exhausted'
    ? 'Dein Kontingent für Explainables ist im Moment aufgebraucht, deshalb habe ich keins erstellt. Ich kann das Thema aber gern hier im Chat einfach erklären.'
    : code === 'budget_unavailable'
      ? 'Ich konnte gerade nicht prüfen, ob noch Kontingent für Explainables frei ist, deshalb habe ich keins erstellt. Versuch es bitte gleich noch einmal.'
      : 'Das Explainable konnte nicht erstellt werden. Versuch es bitte noch einmal mit einer kurzen Beschreibung des Themas.';
}
