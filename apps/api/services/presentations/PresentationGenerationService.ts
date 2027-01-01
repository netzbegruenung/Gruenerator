/**
 * Presentation generation service (reveal.js decks, subtype 'presentations').
 *
 * Chat-side helpers for decks: the structure schema and parser for the
 * create_presentation tool, and the server-side reader that renders a deck's
 * current state as markdown for @mention context injection.
 *
 * Mirrors sheets/SheetGenerationService.ts. Reveal-free on purpose: the Y.Doc
 * schema + markdown formatter come from @gruenerator/contracts, and the tiny
 * slide↔Y.Map mapping is kept local (like buildWorkbookSnapshot) so the API
 * image never pulls in the reveal.js editor package.
 */

import { promisify } from 'util';
import { gunzip, gzip } from 'zlib';

import {
  isPresentationBrand,
  type PresentationBrand,
  PRESENTATION_META_KEYS,
  PRESENTATION_SCHEMA_VERSION,
  PRESENTATION_YDOC_KEYS,
  formatSlidesAsMarkdown,
  slideLayoutSchema,
  type CreationOrigin,
  type Slide,
  type SlideLayout,
} from '@gruenerator/contracts';
import {
  bodyFragmentKey,
  fragmentToMarkdown,
  seedFragmentFromMarkdown,
} from '@gruenerator/contracts/presentations-richtext';
import * as Y from 'yjs';

import { collaborative_documents_init } from '../../database/schema/collaborative.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { createLogger } from '../../utils/logger.js';

const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);
const log = createLogger('PresentationGeneration');

const PRESENTATIONS_SUBTYPE = 'presentations';

export const PRESENTATION_GENERATION_PROMPT = `Du bist ein Präsentations-Assistent für Vereine, Verbände und gemeinnützige Organisationen. Erstelle eine vollständige Präsentation (Foliensatz) basierend auf der Beschreibung.

Antworte NUR mit einem JSON-Objekt in exakt diesem Format:
{
  "title": "Passender Präsentationstitel",
  "slides": [
    { "layout": "title", "title": "Titel der Präsentation", "body": "Untertitel oder Anlass", "notes": "" },
    { "layout": "content", "title": "Ausgangslage", "body": "- Erster Punkt\\n- Zweiter Punkt", "notes": "Kurze Sprechernotiz" }
  ]
}

Regeln:
- 5 bis 12 Folien
- Die erste Folie hat layout "title" (Deckblatt)
- Layouts: "title" = Titelfolie, "content" = Titel + Aufzählung, "split" = zweispaltig, "quote" = Zitat, "image" = Bildfolie
- "body" ist Markdown — nutze "- " für Aufzählungen. Stichpunkte statt Fließtext
- Markdown-Tabellen ("| Spalte | Spalte |") sind erlaubt und der richtige Weg für eine Gegenüberstellung mit gleichartigen Feldern (Quelle/Datum, Jahr/Wert). Höchstens 4 Spalten, sonst passt sie nicht auf die Folie. Fließende Aussagen bleiben eine Aufzählung
- KEINE Bild-URLs erfinden. Ein "![…](…)" nur mit einer URL, die im Auftrag steht — eine geratene Adresse landet als kaputtes Bild auf der Folie
- "notes" sind optionale Sprechernotizen (können leer sein)
- Schreibe jede Folie inhaltlich aus, ohne Fülltext wie "Kernpunkt 1" oder "hier Inhalt einfügen". Fehlen Zahlen, Namen oder Termine der Organisation, erfinde keine: lass die Lücke in eckigen Klammern stehen, z.B. "[Betrag]", höchstens zwei je Folie, und schreibe sonst Aussagen, die ohne sie stimmen. Der Präsentationstitel hat keine Klammern
- Enthält der Auftrag recherchierte Quellen (Zeilen der Form "[1] Titel <URL> — Auszug"), nutze deren Fakten und schließe mit einer Quellenfolie ab, die Titel und vollständige URL je Quelle nennt
- Schreibe auf Deutsch mit geschlechtergerechter Sprache (Genderstern *)`;

export interface PresentationStructure {
  title: string;
  slides: Array<{
    layout: SlideLayout;
    title: string;
    body: string;
    notes: string;
  }>;
}

/**
 * Schema for the forced tool call. Loose on purpose: `parsePresentationStructure`
 * stays the gate and NORMALIZES (unknown layout → 'content', missing body → '')
 * rather than rejecting, so a strict wire schema would turn repairable output
 * into a hard failure. The gain is completeness — fewer slides arriving without
 * a body for the parser to paper over.
 */
export const PRESENTATION_TOOL_SCHEMA: Record<string, unknown> = {
  type: 'object',
  required: ['title', 'slides'],
  additionalProperties: true,
  properties: {
    title: { type: 'string', description: 'Titel der Präsentation' },
    slides: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        required: ['title', 'body'],
        additionalProperties: true,
        properties: {
          layout: {
            type: 'string',
            enum: ['title', 'content', 'split', 'quote', 'image'],
          },
          title: { type: 'string', description: 'Folientitel' },
          // minLength, like DOCUMENT_TOOL_SCHEMA.content and the sheet's
          // required columns: stop a content-less slide at the model boundary
          // instead of shipping a deck with a blank page in it.
          body: {
            type: 'string',
            minLength: 1,
            description: 'Folieninhalt als Markdown, "- " für Aufzählungen',
          },
          notes: { type: 'string', description: 'Sprechernotizen, darf leer sein' },
        },
      },
    },
  },
};

/**
 * Layouts whose `body` IS the slide's content — empty means the audience sees a
 * headline over white space. `title` (title + optional subtitle) and `image`
 * (the picture carries it) legitimately have none, and `code` is handled as a
 * plain string elsewhere.
 */
const LAYOUTS_REQUIRING_BODY: ReadonlySet<SlideLayout> = new Set(['content', 'split', 'quote']);

/**
 * Titles of slides that were announced but left blank.
 *
 * Live failure this exists for: a deck shipped with an empty comparison slide
 * and reported plain success. The generator KNEW — it wrote the gap into the
 * speaker notes, where nobody looks until they are on stage. Feeding this back
 * as a validation error instead makes the model fill the slide on the repair
 * attempt, and an unfixable one fails the turn honestly.
 */
export function findEmptySlides(structure: PresentationStructure): string[] {
  return structure.slides
    .filter((s) => LAYOUTS_REQUIRING_BODY.has(s.layout) && s.body.trim().length === 0)
    .map((s) => s.title);
}

/** Parse the model's JSON (with a fenced-block fallback, like sheets/docs). */
export function parsePresentationStructure(content: string): PresentationStructure | null {
  const tryParse = (raw: string): PresentationStructure | null => {
    try {
      const parsed = JSON.parse(raw) as PresentationStructure;
      if (!parsed || typeof parsed.title !== 'string' || !Array.isArray(parsed.slides)) return null;
      const slides = parsed.slides
        .filter((s) => s && typeof s.title === 'string')
        .slice(0, 15)
        .map((s) => ({
          layout: slideLayoutSchema.safeParse(s.layout).success ? s.layout : 'content',
          title: String(s.title),
          // Some models escape the line break twice; before a lowercase letter it is LaTeX (\nabla).
          body: typeof s.body === 'string' ? s.body.replace(/\\n(?![a-z])/g, '\n') : '',
          notes: typeof s.notes === 'string' ? s.notes : '',
        }));
      if (slides.length === 0) return null;
      return { title: parsed.title, slides };
    } catch {
      return null;
    }
  };

  const direct = tryParse(content.trim());
  if (direct) return direct;
  const match = content.match(/\{[\s\S]*\}/);
  return match ? tryParse(match[0]) : null;
}

/** Non-code slide bodies live in a per-slide Y.XmlFragment (collaborative rich
 * text); code stays a plain string. Mirrors the client's ydocSchema. */
function isCodeLayout(layout: SlideLayout): boolean {
  return layout === 'code';
}

/** Build a slide Y.Map (kept local to avoid importing the reveal editor pkg).
 * Non-code bodies are seeded into a fragment separately (see the caller). */
function buildSlideYMap(slide: Slide): Y.Map<unknown> {
  const m = new Y.Map<unknown>();
  m.set('id', slide.id);
  m.set('layout', slide.layout);
  m.set('title', slide.title);
  if (isCodeLayout(slide.layout)) m.set('body', slide.body);
  m.set('notes', slide.notes);
  m.set('background', slide.background ?? null);
  m.set('transition', slide.transition ?? null);
  m.set('fragments', slide.fragments ?? false);
  m.set('autoAnimate', slide.autoAnimate ?? false);
  m.set('hidden', slide.hidden ?? false);
  m.set('codeLanguage', slide.codeLanguage ?? null);
  m.set('variant', slide.variant ?? 0);
  return m;
}

function readSlideYMap(m: Y.Map<unknown>, ydoc: Y.Doc): Slide {
  const id = String(m.get('id') ?? '');
  const layout = (m.get('layout') as SlideLayout) ?? 'content';
  const body = isCodeLayout(layout)
    ? String(m.get('body') ?? '')
    : fragmentToMarkdown(ydoc.getXmlFragment(bodyFragmentKey(id)));
  return {
    id,
    layout,
    title: String(m.get('title') ?? ''),
    body,
    notes: String(m.get('notes') ?? ''),
    background: (m.get('background') as string | null) ?? null,
    transition: (m.get('transition') as Slide['transition']) ?? null,
    fragments: Boolean(m.get('fragments') ?? false),
    autoAnimate: Boolean(m.get('autoAnimate') ?? false),
    hidden: Boolean(m.get('hidden') ?? false),
    codeLanguage: (m.get('codeLanguage') as string | null) ?? null,
    variant: Number(m.get('variant') ?? 0),
  };
}

function structureToSlides(structure: PresentationStructure): Slide[] {
  return structure.slides.map((s) => ({
    id: crypto.randomUUID(),
    layout: s.layout,
    title: s.title,
    body: s.body,
    notes: s.notes,
    background: null,
    transition: null,
    fragments: false,
  }));
}

/**
 * Create the collaborative_documents row and seed the Y.Doc (gzipped into
 * collaborative_documents_init) so the first editor open finds the slides
 * instead of seeding a blank deck. Only a product without a party creates these:
 * the Grünerator builds canvas decks (`canvasDeckGeneration.ts`).
 */
export async function createPresentationDocument(
  structure: PresentationStructure,
  userId: string,
  createdVia: CreationOrigin
): Promise<{ id: string; title: string }> {
  const db = getPostgresInstance();
  const result = await db.query(
    `INSERT INTO collaborative_documents
      (title, created_by, last_edited_by, document_subtype, permissions, is_public, created_via)
     VALUES ($1, $2, $2, $3, $4, false, $5)
     RETURNING id, title`,
    [
      structure.title,
      userId,
      PRESENTATIONS_SUBTYPE,
      JSON.stringify({ [userId]: { level: 'owner', granted_at: new Date().toISOString() } }),
      createdVia,
    ]
  );
  const id = result[0].id as string;
  const title = result[0].title as string;

  try {
    const ydoc = new Y.Doc();
    const slidesArr = ydoc.getArray<Y.Map<unknown>>(PRESENTATION_YDOC_KEYS.slides);
    const meta = ydoc.getMap<unknown>(PRESENTATION_YDOC_KEYS.meta);
    const slides = structureToSlides(structure);
    ydoc.transact(() => {
      slidesArr.insert(0, slides.map(buildSlideYMap));
      for (const slide of slides) {
        if (!isCodeLayout(slide.layout) && slide.body) {
          seedFragmentFromMarkdown(ydoc.getXmlFragment(bodyFragmentKey(slide.id)), slide.body);
        }
      }
      meta.set(PRESENTATION_META_KEYS.seeded, true);
      meta.set(PRESENTATION_META_KEYS.schemaVersion, PRESENTATION_SCHEMA_VERSION);
      meta.set(PRESENTATION_META_KEYS.brand, 'neutral' satisfies PresentationBrand);
    });
    const compressed = await gzipAsync(Y.encodeStateAsUpdate(ydoc));
    await getDrizzleInstance()
      .insert(collaborative_documents_init)
      .values({ document_id: id, init_data: compressed })
      .onConflictDoNothing();
  } catch (err) {
    // Seed failure is non-fatal: the editor seeds a blank deck on open.
    log.warn(
      `Failed to seed presentation Y.Doc for ${id}: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  return { id, title };
}

export interface LoadedPresentationState {
  id: string;
  title: string;
  slides: Slide[];
  /** Deck brand accent colour (CSS color); drives titles, panels, markers. */
  accentColor: string | null;
  /** Country CI ('de-DE' | 'de-AT') stamped at creation; null on legacy decks. */
  brand: PresentationBrand | null;
  /** Render the party logo on title-layout slides (default true). */
  showLogo: boolean;
}

/**
 * Server-side read of a deck's current state for @mention context. Reconstructs
 * the Y.Doc (snapshot + updates + init cascade, like loadSheetState) and reads
 * the slide array directly — no mutation-log folding, slides are plain Yjs
 * types.
 */
export async function loadPresentationState(
  presentationId: string,
  userId: string
): Promise<LoadedPresentationState | null> {
  const db = getPostgresInstance();

  const docResult = await db.query(
    `SELECT title FROM collaborative_documents
     WHERE id = $1::uuid AND document_subtype = $2 AND is_deleted = false
     AND (created_by = $3::uuid OR permissions ? $3::text
          OR id::text IN (SELECT gcs.content_id FROM group_content_shares gcs
                    INNER JOIN group_memberships gm ON gm.group_id = gcs.group_id AND gm.user_id = $3::uuid AND gm.is_active = TRUE
                    INNER JOIN groups lg ON lg.id = gm.group_id AND lg.deleted_at IS NULL
                    WHERE gcs.content_type = 'collaborative_documents'))`,
    [presentationId, PRESENTATIONS_SUBTYPE, userId]
  );
  if (docResult.length === 0) return null;
  const title = docResult[0].title as string;

  const ydoc = new Y.Doc();
  let hasData = false;

  const snapshotResult = await db.query(
    `SELECT snapshot_data, created_at FROM yjs_document_snapshots
     WHERE document_id = $1 ORDER BY version DESC LIMIT 1`,
    [presentationId]
  );
  if (snapshotResult.length > 0) {
    Y.applyUpdate(ydoc, await gunzipAsync(snapshotResult[0].snapshot_data as Buffer));
    hasData = true;
    const updates = await db.query(
      `SELECT update_data FROM yjs_document_updates
       WHERE document_id = $1 AND created_at > $2 ORDER BY created_at ASC`,
      [presentationId, snapshotResult[0].created_at]
    );
    for (const row of updates) {
      Y.applyUpdate(ydoc, await gunzipAsync(row.update_data as Buffer));
    }
  } else {
    const updates = await db.query(
      `SELECT update_data FROM yjs_document_updates
       WHERE document_id = $1 ORDER BY created_at ASC`,
      [presentationId]
    );
    for (const row of updates) {
      Y.applyUpdate(ydoc, await gunzipAsync(row.update_data as Buffer));
      hasData = true;
    }
    if (!hasData) {
      // Freshly created via chat: only the init seed exists.
      const init = await db.query(
        `SELECT init_data FROM collaborative_documents_init WHERE document_id = $1`,
        [presentationId]
      );
      if (init.length > 0) {
        Y.applyUpdate(ydoc, await gunzipAsync(init[0].init_data as Buffer));
        hasData = true;
      }
    }
  }
  if (!hasData)
    return {
      id: presentationId,
      title,
      slides: [],
      accentColor: null,
      brand: null,
      showLogo: true,
    };

  const slides = ydoc
    .getArray<Y.Map<unknown>>(PRESENTATION_YDOC_KEYS.slides)
    .toArray()
    .map((m) => readSlideYMap(m, ydoc));
  const meta = ydoc.getMap<unknown>(PRESENTATION_YDOC_KEYS.meta);
  const metaAccent = meta.get(PRESENTATION_META_KEYS.accentColor);
  const accentColor = typeof metaAccent === 'string' ? metaAccent : null;
  const metaBrand = meta.get(PRESENTATION_META_KEYS.brand);
  const brand = isPresentationBrand(metaBrand) ? metaBrand : null;
  const showLogo = Boolean(meta.get(PRESENTATION_META_KEYS.showLogo) ?? true);
  return { id: presentationId, title, slides, accentColor, brand, showLogo };
}

/** Render a loaded deck as a markdown outline for LLM context injection. */
export function formatPresentationAsContext(state: LoadedPresentationState): string {
  return formatSlidesAsMarkdown(state.slides, state.title);
}
