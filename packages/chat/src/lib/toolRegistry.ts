// Single platform-neutral registry: tool name → metadata + view kind + parser.
//
// Web (GrueneratorToolUIs / ToolCallUI) and mobile (MessageBubble) both
// dispatch through this registry, so the set of chat tools lives in exactly
// one place — `toolRegistry.vitest.ts` enforces that every tool name the SSE
// mappings can produce has an entry. Platforms only map ToolViewKind →
// component. Metro-safe: zod + toolResults/toolViewModels only.

import { SCHEDULE_POLL_COPY, readSiteFormat, siteFormLabel } from '@gruenerator/contracts';
import { z } from 'zod';

import { productText } from './instanceState';
import {
  getArray,
  getBoolean,
  getNumber,
  getObject,
  getString,
  getToolMeta,
  parseExamples,
  parsePersonResult,
  parsePressemitteilungExamples,
  parseWahlpruefsteinExamples,
  parseResearchResult,
  parseScrapeResult,
  parseSearchCitations,
  parseWebCitations,
  toSerializableCitation,
  type ToolMeta,
} from './toolResults';

import type { SerializableCitation } from '../components/tool-ui/citation/schema';
import type { KeyValueEntry, ToolResultVM, ToolViewKind } from './toolViewModels';

export const UI_TOOL_NAMES = z.enum([
  'gruenerator_search',
  'gruenerator_docs_search',
  'search_sources',
  'search_user_content',
  'web_search',
  'bundestag',
  'parlament_lesen',
  'bundestag_reden',
  'landtag',
  'nationalrat',
  'research',
  'gruenerator_examples_search',
  'gruenerator_pressemitteilung_examples',
  'gruenerator_wahlpruefstein_examples',
  'gruenerator_person_search',
  'scrape_url',
  'generate_image',
  'edit_image',
  'recall_memory',
  'save_memory',
  'search_chat_history',
  'ask_human',
  'run_python',
  'edit_document',
  'edit_current_sharepic',
  'read_sharepic',
  'edit_sharepic',
  'read_sheet',
  'edit_sheet',
  'read_presentation',
  'edit_presentation',
  'read_explainable',
  'edit_explainable',
  'read_document',
  'edit_document_text',
  'mcp_tool',
  'mcp_tool_grant',
  'find_content',
  'documents',
  'boards_tasks',
  'groups',
  'media',
  'notebooks',
  'notebook_quellen',
  'read_pdf_form',
  'fill_pdf_form',
  'reisekosten_abrechnung',
  'reisekosten_abrechnungen',
  'cloud_files',
  'atlassian',
  'text_uebersetzen',
  'recurring_tasks',
  'user_agents',
  'recipes',
  // --- Loop-catalog tools that had no UI entry until now. Every string here is
  // copied verbatim from its API mount site; toolCatalogUiCoverage.vitest.ts in
  // apps/api enforces exactly that. F0: additive only, never renamed.
  'rezept_laden',
  'methode_laden',
  'sharepic',
  // Persisted by the deterministic edit lane (sharepicEditService), not the loop.
  'sharepic_edit',
  'create_document',
  'create_presentation',
  'create_sheet',
  'create_pdf',
  'create_explainable',
  'create_board',
  'umfragen',
  'briefing_lesen',
  'social_posts_lesen',
  'friend_einstellungen',
  'abgeordnetenwatch',
  'summarize',
  'product_knowledge',
  'expand_attachment',
  'dokumente_lesen',
  'bild_ansehen',
  'search_threads',
  'read_artifact',
  'memory',
  'vertonen',
  'vorlagen_vorschlagen',
  'check_sharepic',
  'tabelle_auswerten',
  'browser_action',
  'rechnen',
  // Loader of toolScope.ts: opens the personal-content group for the rest of
  // the turn. Reports through the status line only (isSearchProgressTool).
  'meine_inhalte_laden',
  // Browser agent (website_erkunden) and its toolScope loader. The live session
  // renders from `custom.browserSession`; the card here is the plain fallback.
  'website_erkunden',
  'website_werkzeug_laden',
  // Lader der Parlamentsgruppe (parlament_lesen, bundestag_reden, …).
  'parlament_werkzeuge_laden',
  // Sucht zurückgestellte Werkzeuge eines grossen Konnektors (mcpToolSearch.ts).
  'mcp_werkzeuge_suchen',
  // `@antragsgruennrw` und der Lader seiner Gruppe.
  'antragsgruen',
  'antragsgruen_lesen',
  'antragsgruen_auswerten',
  'antragsgruen_werkzeuge_laden',
  'antragsgruen_seite_anlegen',
  'antragsgruen_antrag_stellen',
  'antragsgruen_tagesordnung',
  'antragsgruen_seite_lesen',
  // nuudel-Umfragen und der Lader ihrer Gruppe.
  'nuudel_werkzeuge_laden',
  'nuudel_umfrage_anlegen',
  'nuudel_umfrage_lesen',
  'nuudel_umfrage_bearbeiten',
  'nuudel_umfrage_loeschen',
  // Terminumfragen des Grünerators und der Lader ihrer Gruppe.
  'terminumfragen_werkzeuge_laden',
  'terminumfragen_lesen',
  'terminumfrage_anlegen',
  'terminumfrage_bearbeiten',
  'terminumfrage_antworten',
  'terminumfrage_kalender_abgleichen',
  'terminumfrage_teilen',
  'terminumfrage_festlegen',
  'terminumfrage_loeschen',
  // Kalender und Meetings und der Lader ihrer Gruppe.
  'meetings_werkzeuge_laden',
  'kalender_lesen',
  'meetings_lesen',
  'meeting_aufgaben_uebernehmen',
  'meeting_teilen',
  'termin_anlegen',
  'termin_bearbeiten',
  'termin_loeschen',
  // Sites (eigene Websites) und der Lader ihrer Gruppe.
  'sites_werkzeuge_laden',
  'sites_lesen',
  'site_anlegen',
  'site_form_anlegen',
  'site_skizze',
  'site_bearbeiten',
  'site_neu_aufbauen',
  'site_veroeffentlichen',
  'blog_lesen',
  'blog_artikel_schreiben',
  'blog_artikel_veroeffentlichen',
  'blog_artikel_loeschen',
  'chatbot_lesen',
  'chatbot_einrichten',
  'chatbot_entfernen',
]);
export type UiToolName = z.infer<typeof UI_TOOL_NAMES>;

export interface ToolRegistryEntry {
  meta: ToolMeta;
  kind: ToolViewKind;
  /** Tolerant — never throws; degrades to text-note/key-value on unexpected shapes. */
  parse: (args: unknown, result: unknown) => ToolResultVM;
}

// ---------------------------------------------------------------------------
// Generic fallback: renders ANY tool result legibly (replaces web's raw JSON
// dump and mobile's bare pill for unregistered tools).
// ---------------------------------------------------------------------------

const MARKDOWNISH_KEYS = ['answer', 'markdown', 'content', 'text', 'summary'];
const LIFTED_KEYS = new Set([
  ...MARKDOWNISH_KEYS,
  'results',
  'citations',
  'image',
  'imageUrl',
  // Lifted so an unregistered failing tool does not show its failure as a
  // key/value row literally labelled "error"; the card renders it as an error.
  'error',
  // Live-only success flag (parseSSEStream folds it in); never a data row.
  'ok',
]);

function liftCitations(result: unknown): SerializableCitation[] {
  const items =
    getArray(result, 'results') ??
    getArray(result, 'citations') ??
    (Array.isArray(result) ? result : null);
  if (!items) return [];
  return items
    .filter((item) => getString(item, 'url'))
    .slice(0, 5)
    .map((item, i) => toSerializableCitation(item, i, 'webpage'));
}

function liftMarkdown(result: unknown): string | null {
  for (const key of MARKDOWNISH_KEYS) {
    const val = getString(result, key);
    if (val && val.length > 120) return val;
  }
  return null;
}

function liftImageUrl(result: unknown): string | null {
  return getString(getObject(result, 'image'), 'url') ?? getString(result, 'imageUrl');
}

export function parseGenericFallback(_args: unknown, result: unknown): ToolResultVM {
  if (result == null) return { kind: 'text-note', text: '' };
  if (typeof result === 'string') return { kind: 'text-note', text: result };

  const citations = liftCitations(result);
  const markdown = liftMarkdown(result);
  const imageUrl = liftImageUrl(result);

  const entries: KeyValueEntry[] = [];
  if (typeof result === 'object' && !Array.isArray(result)) {
    for (const [key, val] of Object.entries(result as Record<string, unknown>)) {
      if (entries.length >= 8) break;
      if (LIFTED_KEYS.has(key)) continue;
      if (typeof val === 'string' && val && val.length <= 120) {
        entries.push({ label: key, value: val });
      } else if (typeof val === 'number' || typeof val === 'boolean') {
        entries.push({ label: key, value: String(val) });
      }
    }
  }

  // A pure text payload reads better as a note than as a one-row table.
  if (!entries.length && !citations.length && !imageUrl && markdown) {
    return { kind: 'text-note', text: markdown };
  }
  return { kind: 'key-value', entries, citations, markdown, imageUrl };
}

// ---------------------------------------------------------------------------
// Per-tool parsers (thin VM wrappers over the tolerant toolResults accessors).
// ---------------------------------------------------------------------------

function parseImageVM(args: unknown, result: unknown): ToolResultVM {
  const image = getObject(result, 'image');
  const url = getString(image, 'url') ?? getString(result, 'url') ?? getString(result, 'imageUrl');
  if (!url) return parseGenericFallback(args, result);
  const prompt = getString(args, 'prompt') ?? getString(image, 'prompt');
  return { kind: 'image', url, prompt, alt: prompt };
}

/** Field inventory of a PDF form — a compact summary, never the raw list (a
 *  200-field form would bury the card). */
function parsePdfFormReadVM(args: unknown, result: unknown): ToolResultVM {
  const fieldCount = getNumber(result, 'fieldCount');
  if (fieldCount == null) return parseGenericFallback(args, result);
  if (fieldCount === 0) {
    return {
      kind: 'text-note',
      text: getString(result, 'note') ?? 'Dieses PDF hat keine ausfüllbaren Formularfelder.',
    };
  }
  const shown = getArray(result, 'fields')?.length ?? 0;
  const entries: KeyValueEntry[] = [
    { label: 'Datei', value: getString(result, 'fileName') ?? '—' },
    { label: 'Felder', value: String(fieldCount) },
  ];
  // Paged reads must say so — otherwise the card implies the whole form.
  if (getBoolean(result, 'hasMore')) {
    entries.push({ label: 'Gelesen', value: `${shown} von ${fieldCount}` });
  }
  return { kind: 'key-value', entries, citations: [], markdown: null, imageUrl: null };
}

/** Vertonung outcome. The file itself renders in the compute card below. */
function parseVertonenVM(args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  const fileName = getString(result, 'fileName');
  if (!fileName) return parseGenericFallback(args, result);
  const laenge = getString(result, 'laenge');
  return {
    kind: 'text-note',
    text: laenge ? `„${fileName}" erstellt · ${laenge}` : `„${fileName}" erstellt.`,
  };
}

function parseVorlagenVM(args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  const vorlagen = (result as { vorlagen?: unknown } | null)?.vorlagen;
  if (!Array.isArray(vorlagen)) return parseGenericFallback(args, result);
  return {
    kind: 'text-note',
    text:
      vorlagen.length === 1
        ? '1 Vorlage vorgeschlagen'
        : `${vorlagen.length} Vorlagen vorgeschlagen`,
  };
}

/** Befund der Sharepic-Prüfung: die Probleme, nicht das Patch-Detail. */
function parseCheckSharepicVM(args: unknown, result: unknown): ToolResultVM {
  const note = getString(result, 'note') ?? getString(result, 'error');
  if (note) return { kind: 'text-note', text: note };
  const issues = (result as { issues?: unknown } | null)?.issues;
  if (!Array.isArray(issues)) return parseGenericFallback(args, result);
  return {
    kind: 'text-note',
    text: issues.length === 0 ? 'Keine Probleme gefunden' : issues.map(String).join('\n'),
  };
}

/** Fill outcome. Counts, not the field list — the arrays may be truncated. */
function parsePdfFormFillVM(args: unknown, result: unknown): ToolResultVM {
  const fileName = getString(result, 'fileName');
  const filled = getNumber(result, 'filledCount');
  if (!fileName || filled == null) return parseGenericFallback(args, result);
  const skipped = getNumber(result, 'skippedCount');
  const skipNote = skipped ? ` ${skipped} Feld(er) übersprungen.` : '';
  return {
    kind: 'text-note',
    text: `${filled} Feld(er) in „${fileName}" ausgefüllt.${skipNote}`,
  };
}

// reisekosten_abrechnung: totals only — the PDF renders in the compute card,
// the breakdown and open questions belong in the answer.
const eur = (n: number) =>
  `${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

function parseReisekostenVM(args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  const aufstellung = getObject(result, 'aufstellung');
  const gesamt = getNumber(aufstellung, 'gesamt');
  const auszahlung = getNumber(aufstellung, 'auszahlung');
  if (gesamt == null || auszahlung == null) return parseGenericFallback(args, result);
  const fileName = getString(result, 'fileName');
  const offen = getArray(result, 'fehler')?.length ?? 0;
  const gespeichert = getObject(result, 'abrechnung') ? ' Unter Reisekosten gespeichert.' : '';
  const suffix = fileName
    ? ` „${fileName}" erstellt.${gespeichert}`
    : offen > 0
      ? ` ${offen} Angabe(n) fehlen noch.`
      : '';
  return {
    kind: 'text-note',
    text: `Gesamt ${eur(gesamt)}, Auszahlung ${eur(auszahlung)}.${suffix}`,
  };
}

// reisekosten_abrechnungen: how many were found, or which one was read.
function parseReisekostenLesenVM(args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  const anzahl = getNumber(result, 'anzahl');
  if (anzahl != null) {
    return {
      kind: 'text-note',
      text: anzahl === 1 ? '1 gespeicherte Abrechnung.' : `${anzahl} gespeicherte Abrechnungen.`,
    };
  }
  const anlass = getString(getObject(result, 'reise'), 'anlass');
  return anlass
    ? { kind: 'text-note', text: `Abrechnung „${anlass}" gelesen.` }
    : parseGenericFallback(args, result);
}

// text_uebersetzen: the card IS the translation — the model repeats it in
// the answer, but the card lets the person copy the untouched DeepL output.
function parseTranslationVM(args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  const text = getString(result, 'uebersetzung');
  if (!text) return parseGenericFallback(args, result);
  return { kind: 'text-note', text };
}

function parseTextNoteVM(args: unknown, result: unknown): ToolResultVM {
  const text =
    typeof result === 'string'
      ? result
      : (getString(result, 'summary') ??
        getString(result, 'memory') ??
        getString(result, 'message') ??
        // product_knowledge returns instruction prose, umfragen a poll digest.
        getString(result, 'knowledge') ??
        getString(result, 'umfragen'));
  if (!text) return parseGenericFallback(args, result);
  return { kind: 'text-note', text };
}

// memory draws no card in the chat (SEARCH_PROGRESS_TOOLS in toolStatusLine.ts);
// the entry exists so a label resolves and the drift guard stays total. The
// note names the action only, never the saved text or the model-facing `hinweis`.
function parseMemoryVM(args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  if (getBoolean(result, 'gespeichert')) return { kind: 'text-note', text: 'Gemerkt' };
  if (getBoolean(result, 'aktualisiert')) return { kind: 'text-note', text: 'Aktualisiert' };
  if (getBoolean(result, 'vergessen')) return { kind: 'text-note', text: 'Vergessen' };
  return parseGenericFallback(args, result);
}

// rezept_laden is a SWITCH, not a search: it registers a writing recipe for the
// rest of the turn and returns a tiny acknowledgement. Show the recipe TITLE —
// never the mention id (`presse`) and never `hinweis`, which is an instruction
// addressed to the model, not to the reader.
function parseRecipeVM(args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  if (!getBoolean(result, 'geladen')) {
    const grund = getString(result, 'grund');
    return { kind: 'text-note', text: grund ?? 'Rezept konnte nicht geladen werden.' };
  }
  const titel = getString(result, 'titel') ?? getString(result, 'rezept');
  if (!titel) return parseGenericFallback(args, result);
  return { kind: 'text-note', text: `Rezept „${titel}" geladen.` };
}

// The doc family already renders a rich DocumentCreatedCard off the `done`
// metadata, so this card stays deliberately slim — two cards for one artifact
// would double-represent it. A creating tool's `note` is an instruction to the
// model ("Rufe das Tool NICHT erneut auf"), never a line for the reader.
function parseArtifactCreatedVM(_args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  const title = getString(getObject(result, 'document'), 'title');
  return { kind: 'text-note', text: title ? `„${title}" erstellt.` : 'Erstellt.' };
}

// create_pdf carries a self-check the user can see NOWHERE else: `probleme` is
// dropped entirely by the generic fallback's 8-entry <dl>. One row per problem.
function parsePdfCreatedVM(args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  const title = getString(getObject(result, 'document'), 'title');
  if (!title) return parseGenericFallback(args, result);

  const entries: KeyValueEntry[] = [{ label: 'Datei', value: title }];
  const fields = getArray(result, 'felder');
  if (fields?.length) entries.push({ label: 'Felder', value: String(fields.length) });
  for (const [i, problem] of (getArray(result, 'probleme') ?? []).entries()) {
    const text = typeof problem === 'string' ? problem : getString(problem, 'hinweis');
    if (text) entries.push({ label: i === 0 ? 'Prüfung' : ' ', value: text });
  }
  return { kind: 'key-value', entries, citations: [], markdown: null, imageUrl: null };
}

// Boards emit no document_created event — this card is the ONLY place a created
// board is ever named, which is why it carries the title rather than staying slim.
function parseBoardCreatedVM(_args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  const title = getString(getObject(result, 'board'), 'title');
  return { kind: 'text-note', text: title ? `Board „${title}" erstellt.` : 'Board erstellt.' };
}

// The variants themselves render in SharepicVariantStack; the card only reports.
function parseSharepicVM(_args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  return { kind: 'text-note', text: error ?? 'Sharepic erstellt.' };
}

// The edited picture re-renders via `sharepic_updated`; the card names the
// change. The rest of the result is canvas/variant UUIDs nobody should see.
function parseSharepicEditVM(args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  const summary = getString(result, 'summary');
  return summary ? { kind: 'text-note', text: summary } : parseGenericFallback(args, result);
}

// read_artifact has an ambiguous-match branch (`candidates`) that the generic
// fallback loses completely — it is exactly the branch the reader must act on.
function parseReadArtifactVM(args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };

  const candidates = getArray(result, 'candidates');
  if (candidates?.length) {
    const entries: KeyValueEntry[] = candidates.flatMap((c) => {
      const title = getString(c, 'title');
      return title ? [{ label: title, value: getString(c, 'id') ?? '' }] : [];
    });
    if (entries.length) {
      return { kind: 'key-value', entries, citations: [], markdown: null, imageUrl: null };
    }
  }

  const title = getString(result, 'title') ?? getString(getObject(result, 'document'), 'title');
  if (title) {
    const truncated = getBoolean(result, 'truncated') ? ' (gekürzt)' : '';
    return { kind: 'text-note', text: `${title}${truncated}` };
  }
  return parseGenericFallback(args, result);
}

function parseLinkPreviewVM(args: unknown, result: unknown): ToolResultVM {
  const page = parseScrapeResult(args, result);
  if (!page) return parseGenericFallback(args, result);
  return {
    kind: 'link-preview',
    href: page.url,
    title: page.domain ?? page.url,
    description: page.snippet || null,
    domain: page.domain,
    // No favicon: the source's own domain line plus the SourceGlyph identify it
    // without a request to a third-party icon service (see urlUtils).
    favicon: null,
  };
}

// Personal-data resource tools (find_content/documents/boards_tasks/notebooks)
// return `{ results: [{title, url, snippet}] }` for list/search actions → a
// clickable citation list; other actions (get/get_cards) return a detail object
// → the generic key-value fallback. One parser covers both.
function parsePersonalDataVM(args: unknown, result: unknown): ToolResultVM {
  const items = getArray(result, 'results');
  if (items && items.length) {
    return { kind: 'citations', citations: parseSearchCitations(result) };
  }
  return parseGenericFallback(args, result);
}

// notebooks hat neben den Listen zwei eigene Formen: `search` liefert
// `{answer, citations[]}` — die Antwort als Markdown, die Zitate als Liste —
// und `get` ein `{notebook}`-Detailobjekt. Beide fielen sonst in den
// generischen <dl>-Dump; alles andere (list, Vorgänge) geht weiter über
// `parsePersonalDataVM`.
function parseNotebooksVM(args: unknown, result: unknown): ToolResultVM {
  const answer = getString(result, 'answer');
  if (answer) {
    const citations = (getArray(result, 'citations') ?? [])
      .slice(0, 5)
      .map((c, i) => toSerializableCitation(c, i, 'document'));
    const notebook = getString(result, 'notebook');
    return {
      kind: 'key-value',
      entries: notebook ? [{ label: 'Notebook', value: notebook }] : [],
      citations,
      markdown: answer,
      imageUrl: null,
    };
  }
  const notebook = getObject(result, 'notebook');
  if (notebook) {
    const entries: KeyValueEntry[] = [];
    const name = getString(notebook, 'name');
    if (name) entries.push({ label: 'Notebook', value: name });
    const count = getNumber(notebook, 'documentCount');
    if (count != null) entries.push({ label: 'Dokumente', value: String(count) });
    const pending = getNumber(notebook, 'pendingCount');
    if (pending) entries.push({ label: 'Neue Dateien', value: String(pending) });
    const folders = getArray(notebook, 'wolkeFolders') ?? [];
    if (folders.length) {
      entries.push({
        label: productText('Wolke-Ordner'),
        value: folders.map((f) => getString(f, 'folderName') ?? '—').join(', '),
      });
    }
    const groups = getArray(notebook, 'sharedGroups') ?? [];
    if (groups.length) {
      entries.push({
        label: 'Geteilt mit',
        value: groups.map((g) => getString(g, 'name') ?? '—').join(', '),
      });
    }
    // Ein frisch angelegtes Notebook (`create`) hat nur name + url.
    if (entries.length === 1 && getString(notebook, 'url')) {
      return { kind: 'text-note', text: `Notebook „${name}" angelegt.` };
    }
    return { kind: 'key-value', entries, citations: [], markdown: null, imageUrl: null };
  }
  return parsePersonalDataVM(args, result);
}

// notebook_quellen: list sind Zeilen wie bei den anderen Personal-Data-Werkzeugen;
// outline eine Gliederung (eine Zeile je Abschnitt), read eine Textscheibe und
// find Rohpassagen mit Fundstelle — als Zitatliste wie `notebooks.search`.
// grep/rank sind Zeilen je Quelle, stats Schlüssel/Wert, cite eine Zitatliste
// (notebookSourceReadActions.ts). `exhaustive: false` steht sichtbar in der Karte.
// Die Schreibaktionen liefern {ok, note, …}: die Notiz ist das Ergebnis.
function parseNotebookSourcesVM(args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  const note = getString(result, 'note');
  if (note && getBoolean(result, 'ok')) return { kind: 'text-note', text: note };

  const scan = parseNotebookSourceScanVM(result);
  if (scan) return scan;

  const outline = getArray(result, 'outline');
  if (outline) {
    const entries: KeyValueEntry[] = outline.map((e) => {
      const heading = getString(e, 'heading') ?? '(ohne Überschrift)';
      const pageFrom = getNumber(e, 'pageFrom');
      const pageTo = getNumber(e, 'pageTo');
      const pages =
        pageFrom == null
          ? ''
          : pageFrom === pageTo
            ? ` · S. ${pageFrom}`
            : ` · S. ${pageFrom}–${pageTo}`;
      return {
        label: heading,
        value: `Chunks ${getNumber(e, 'chunkFrom') ?? '?'}–${getNumber(e, 'chunkTo') ?? '?'}${pages}`,
      };
    });
    return { kind: 'key-value', entries, citations: [], markdown: null, imageUrl: null };
  }

  const text = getString(result, 'text');
  if (text) {
    const title = getString(getObject(result, 'source'), 'title') ?? 'Quelle';
    const from = getNumber(result, 'from');
    const to = getNumber(result, 'to');
    const total = getNumber(result, 'total');
    const range =
      from != null && to != null && total != null ? ` · Zeichen ${from}–${to} von ${total}` : '';
    return { kind: 'text-note', text: `${title}${range}\n\n${text}` };
  }

  const passages = getArray(result, 'passages');
  if (passages) {
    const citations = passages.slice(0, 5).map((p, i) => {
      const page = getNumber(p, 'pageNumber');
      const title = getString(p, 'title') ?? 'Quelle';
      return toSerializableCitation(
        { title: page != null ? `${title}, S. ${page}` : title, excerpt: getString(p, 'excerpt') },
        i,
        'document'
      );
    });
    const notebook = getString(result, 'notebook');
    return {
      kind: 'key-value',
      entries: notebook ? [{ label: 'Notebook', value: notebook }] : [],
      citations,
      markdown: null,
      imageUrl: null,
    };
  }

  return parsePersonalDataVM(args, result);
}

function keyValue(entries: KeyValueEntry[]): ToolResultVM {
  return { kind: 'key-value', entries, citations: [], markdown: null, imageUrl: null };
}

function notebookSourceCitation(item: unknown, index: number, excerptKey: string) {
  const page = getNumber(item, 'pageNumber');
  const title = getString(item, 'title') ?? 'Quelle';
  return toSerializableCitation(
    { title: page != null ? `${title}, S. ${page}` : title, excerpt: getString(item, excerptKey) },
    index,
    'document'
  );
}

/** grep, stats, rank und cite — `null` für die übrigen Formen. */
function parseNotebookSourceScanVM(result: unknown): ToolResultVM | null {
  // `getBoolean` meldet ein fehlendes Feld als false — hier zählt, ob es da ist.
  const has = (key: string) => typeof result === 'object' && result !== null && key in result;
  const incomplete = has('exhaustive') && !getBoolean(result, 'exhaustive');
  const note = getString(result, 'note');

  const totals = getObject(result, 'totals');
  if (totals) {
    const labels: Array<[string, string]> = [
      ['words', 'Wörter'],
      ['chars', 'Zeichen'],
      ['sentences', 'Sätze'],
      ['paragraphs', 'Absätze'],
      ['pages', 'Seiten'],
      ['chunks', 'Chunks'],
    ];
    const entries: KeyValueEntry[] = labels.flatMap(([key, label]) => {
      const n = getNumber(totals, key);
      return n == null ? [] : [{ label, value: incomplete ? `mindestens ${n}` : String(n) }];
    });
    const lemmas = getArray(result, 'lemmas') ?? [];
    if (lemmas.length) {
      entries.push({
        label: 'Häufigste Lemmata',
        value: lemmas
          .slice(0, 10)
          .map((l) => `${getString(l, 'lemma') ?? '?'} ${getNumber(l, 'count') ?? '?'}`)
          .join(', '),
      });
    }
    for (const l of getArray(result, 'lemmaOf') ?? []) {
      entries.push({
        label: `Formen von „${getString(l, 'lemma') ?? '?'}"`,
        value: String(getNumber(l, 'total') ?? 0),
      });
    }
    if (note) entries.push({ label: 'Hinweis', value: note });
    return keyValue(entries);
  }

  const totalHits = getNumber(result, 'totalHits');
  const perSource = getArray(result, 'perSource');
  if (totalHits != null && perSource) {
    const phrase = getString(result, 'phrase') ?? '';
    return keyValue([
      {
        label: `„${phrase}"`,
        value: incomplete
          ? `mindestens ${totalHits} Treffer (nicht alle Quellen gelesen)`
          : `${totalHits} Treffer`,
      },
      ...perSource.map((p) => ({
        label: getString(p, 'title') ?? 'Quelle',
        value: `${getNumber(p, 'count') ?? 0} Treffer`,
      })),
    ]);
  }

  const ranking = getArray(result, 'ranking');
  if (ranking) {
    const entries: KeyValueEntry[] = ranking.map((r) => {
      const value = getString(r, 'value') ?? getNumber(r, 'value');
      return {
        label: `${getNumber(r, 'rank') ?? '?'}. ${getString(r, 'title') ?? 'Quelle'}`,
        value: `${value ?? '—'} ${getString(r, 'unit') ?? ''}`.trim(),
      };
    });
    if (note) entries.push({ label: 'Hinweis', value: note });
    return keyValue(entries);
  }

  if (has('found') && getBoolean(result, 'found')) {
    return { kind: 'citations', citations: [notebookSourceCitation(result, 0, 'matched')] };
  }
  const candidates = getArray(result, 'candidates');
  if (has('found') || candidates) {
    if (!candidates?.length) {
      return { kind: 'text-note', text: note ?? 'Keine passende Stelle gefunden.' };
    }
    return {
      kind: 'citations',
      citations: candidates.slice(0, 5).map((c, i) => notebookSourceCitation(c, i, 'sentence')),
    };
  }
  return null;
}

// groups: `get` liefert ein `{group}`-Detailobjekt (groupTools.ts) — ohne Zweig
// fiel es in den generischen <dl>-Dump mit englischen Schlüsseln. Listen
// (list/find/content) und Vorgänge gehen weiter über `parsePersonalDataVM`.
function parseGroupsVM(args: unknown, result: unknown): ToolResultVM {
  const group = getObject(result, 'group');
  if (group) {
    const entries: KeyValueEntry[] = [];
    const name = getString(group, 'name');
    if (name) entries.push({ label: 'Projekt', value: name });
    const description = getString(group, 'description');
    if (description) entries.push({ label: 'Beschreibung', value: description });
    entries.push({
      label: 'Rolle',
      value: getBoolean(group, 'isAdmin') ? 'Admin' : 'Mitglied',
    });
    const members = getNumber(group, 'memberCount');
    if (members != null) entries.push({ label: 'Mitglieder', value: String(members) });
    entries.push({
      label: 'Sichtbarkeit',
      value: getBoolean(group, 'isPublic') ? 'Öffentlich gelistet' : 'Privat',
    });
    const content = getNumber(group, 'contentCount');
    if (content != null) entries.push({ label: 'Geteilte Inhalte', value: String(content) });
    return { kind: 'key-value', entries, citations: [], markdown: null, imageUrl: null };
  }
  return parsePersonalDataVM(args, result);
}

// recurring_tasks: `get` liefert ein `{task}`-Detailobjekt mit fertigen
// Etiketten (recurringTaskTools.ts) — der Takt wird serverseitig beschrieben,
// damit die Wochentagsliste nicht ein drittes Mal existiert. Listen und
// Vorgänge gehen weiter über `parsePersonalDataVM`.
function parseRecurringTasksVM(args: unknown, result: unknown): ToolResultVM {
  const task = getObject(result, 'task');
  if (task) {
    const entries: KeyValueEntry[] = [];
    const title = getString(task, 'title');
    if (title) entries.push({ label: 'Aufgabe', value: title });
    const takt = getString(task, 'recurrenceLabel');
    if (takt) entries.push({ label: 'Takt', value: takt });
    const delivery = getString(task, 'deliveryLabel');
    if (delivery) entries.push({ label: 'Zustellung', value: delivery });
    const agent = getString(task, 'agentTitle') ?? getString(task, 'agentIdentifier');
    entries.push({ label: 'Agent', value: agent ?? 'Grünerator (Standard)' });
    entries.push({ label: 'Status', value: getBoolean(task, 'enabled') ? 'Aktiv' : 'Pausiert' });
    const runs = getArray(result, 'runs') ?? [];
    if (runs.length) {
      entries.push({
        label: 'Letzte Läufe',
        value: runs.map((r) => getString(r, 'statusLabel') ?? '—').join(', '),
      });
    }
    return { kind: 'key-value', entries, citations: [], markdown: null, imageUrl: null };
  }
  return parsePersonalDataVM(args, result);
}

// user_agents: `get` liefert ein `{agent}`-Detailobjekt mit fertigen Etiketten
// (userAgentTools.ts); Listen gehen über `parsePersonalDataVM`, die Karten-
// Aktionen und Fehler als Notiz — sonst zeigte der generische Fallback
// `ok`/`needsConfirmation` als Tabellenzeilen.
function parseUserAgentsVM(args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  const agent = getObject(result, 'agent');
  if (agent) {
    const entries: KeyValueEntry[] = [];
    const title = getString(agent, 'title');
    if (title) entries.push({ label: 'Name', value: title });
    const description = getString(agent, 'description');
    if (description) entries.push({ label: 'Beschreibung', value: description });
    const shared = getString(agent, 'sharedFromGroup');
    if (shared) {
      entries.push({ label: 'Geteilt aus', value: shared });
      return { kind: 'key-value', entries, citations: [], markdown: null, imageUrl: null };
    }
    const tools = getString(agent, 'toolLabels');
    if (tools) entries.push({ label: 'Werkzeuge', value: tools });
    const recipes = getArray(agent, 'skillMentions') ?? [];
    if (recipes.length) {
      entries.push({ label: 'Rezepte', value: recipes.map((r) => String(r)).join(', ') });
    }
    const notebooks = getArray(agent, 'notebooks') ?? [];
    if (notebooks.length) {
      entries.push({
        label: 'Notebooks',
        value: notebooks.map((n) => getString(n, 'name') ?? '—').join(', '),
      });
    }
    const visibility = getString(agent, 'shareModeLabel');
    if (visibility) entries.push({ label: 'Sichtbarkeit', value: visibility });
    return { kind: 'key-value', entries, citations: [], markdown: null, imageUrl: null };
  }
  const items = getArray(result, 'results');
  if (items && items.length) return parsePersonalDataVM(args, result);
  const note = getString(result, 'note');
  if (note) return { kind: 'text-note', text: note };
  return parseGenericFallback(args, result);
}

// recipes: `get` liefert `{recipe}` — für eine eigene Textform mit Art,
// Textsorte, Beispielzahl und Stilblock, für ein mitgeliefertes Rezept nur
// Titel, Beschreibung und den Hinweis (der Rumpf bleibt serverseitig).
// Listen gehen über `parsePersonalDataVM`, create/add_examples/delete und
// Fehler als Notiz.
function parseRecipesVM(args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  const note = getString(result, 'note');
  if (note) return { kind: 'text-note', text: note };
  const recipe = getObject(result, 'recipe');
  if (recipe) {
    const entries: KeyValueEntry[] = [];
    const title = getString(recipe, 'title');
    if (title) entries.push({ label: 'Name', value: title });
    const mention = getString(recipe, 'mention');
    if (mention) entries.push({ label: 'Mention', value: `@${mention}` });
    if (getString(recipe, 'source') === 'system') {
      const description = getString(recipe, 'description');
      if (description) entries.push({ label: 'Beschreibung', value: description });
      entries.push({ label: 'Art', value: 'Mitgeliefertes Rezept' });
      return { kind: 'key-value', entries, citations: [], markdown: null, imageUrl: null };
    }
    const kind = getString(recipe, 'kindLabel');
    if (kind) entries.push({ label: 'Art', value: kind });
    const textType = getString(recipe, 'textTypeLabel');
    if (textType) entries.push({ label: 'Textsorte', value: textType });
    const count = getNumber(recipe, 'exampleCount');
    if (count != null) entries.push({ label: 'Beispiele', value: String(count) });
    const shared = getString(recipe, 'sharedFromGroup');
    if (shared) entries.push({ label: 'Geteilt aus', value: shared });
    const style = getString(recipe, 'styleBlock');
    if (style) {
      entries.push({
        label: getBoolean(recipe, 'styleTruncated') ? 'Stil (gekürzt)' : 'Stil',
        value: style,
      });
    }
    return { kind: 'key-value', entries, citations: [], markdown: null, imageUrl: null };
  }
  const items = getArray(result, 'results');
  if (items && items.length) return parsePersonalDataVM(args, result);
  return parseGenericFallback(args, result);
}

// edit_document (agentic editor edit): the loop step that plans + applies typed
// ops to the open sheet/presentation/board. Result is lean — {ok, operationCount,
// opSummary} | {ok, operationCount:0, note} | {error} — so a compact text-note
// card ("2 Änderungen übernommen · 2× add_slide") reads best.
function parseEditDocumentVM(_args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  const note = getString(result, 'note');
  if (note) return { kind: 'text-note', text: note };
  const rawCount = (result as { operationCount?: unknown } | null)?.operationCount;
  const n = typeof rawCount === 'number' ? rawCount : null;
  if (n === 0) return { kind: 'text-note', text: 'Keine Änderung nötig.' };
  const summary = getString(result, 'opSummary');
  const head = n != null ? `${n} Änderung${n === 1 ? '' : 'en'} übernommen` : 'Änderung übernommen';
  return { kind: 'text-note', text: summary ? `${head} · ${summary}` : head };
}

// edit_current_sharepic (spec path of a creator sharepic): {ok, slideCount,
// hinweis?} | {error}. The deck itself is replaced client-side.
function parseEditSharepicVM(_args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  const unchanged = getBoolean(result, 'unchanged');
  const n = getNumber(result, 'slideCount');
  const parts = [unchanged ? 'Keine Änderung' : 'Sharepic überarbeitet'];
  if (n != null && !unchanged) parts.push(`${n} Folie${n === 1 ? '' : 'n'}`);
  const hinweis = getString(result, 'hinweis');
  if (hinweis) parts.push(hinweis);
  return { kind: 'text-note', text: parts.join(' · ') };
}

function parseReadSharepicVM(_args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  const n = getNumber(result, 'slideCount');
  return {
    kind: 'text-note',
    text: n != null ? `Sharepic gelesen · ${n} Folie${n === 1 ? '' : 'n'}` : 'Sharepic gelesen',
  };
}

// Die neue Karte kommt über `sharepic_complete`; die Werkzeugkarte nennt nur die Änderung.
function parseEditSharepicLoopVM(_args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  return { kind: 'text-note', text: getString(result, 'summary') ?? 'Sharepic überarbeitet' };
}

function parseReadSheetVM(_args: unknown, result: unknown): ToolResultVM {
  return { kind: 'text-note', text: getString(result, 'error') ?? 'Tabelle gelesen' };
}

function parseReadDocumentVM(_args: unknown, result: unknown): ToolResultVM {
  return { kind: 'text-note', text: getString(result, 'error') ?? 'Dokument gelesen' };
}

// Die Rückfrage zeigt die Stellen als vorher/nachher — das ist die kompakte Karte.
function parseEditDocumentTextVM(_args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  const changes = getString(result, 'aenderungen');
  if (changes) return { kind: 'text-note', text: `Zur Bestätigung:\n${changes}` };
  return { kind: 'text-note', text: getString(result, 'note') ?? 'Dokument geändert' };
}

function parseReadExplainableVM(_args: unknown, result: unknown): ToolResultVM {
  return { kind: 'text-note', text: getString(result, 'error') ?? 'Explainable gelesen' };
}

function parseReadPresentationVM(_args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };
  const n = getNumber(result, 'slideCount');
  return {
    kind: 'text-note',
    text:
      n != null ? `Präsentation gelesen · ${n} Folie${n === 1 ? '' : 'n'}` : 'Präsentation gelesen',
  };
}

// Rückfrage (needsConfirmation) und Erfolg tragen beide `note` — Tabelle wie Präsentation.
function parseArtifactEditVM(_args: unknown, result: unknown): ToolResultVM {
  return {
    kind: 'text-note',
    text: getString(result, 'error') ?? getString(result, 'note') ?? 'Änderung übernommen',
  };
}

// cloud_files hat vier Ergebnisformen: eine Ordner-/Trefferliste (`entries`),
// eine Verbindungsliste (`connections`), ein gelesenes Dokument (nur
// `resultCount`/`sources` — die Zitate laufen über die Quellen-Registry, nicht
// über die Karte) und Status-/Fehlerzeilen. Ein Parser deckt alle vier ab.
//
// Die Kürzungs-Notiz wird bewusst MITGERENDERT: eine abgeschnittene Liste, die
// wie eine vollständige aussieht, ist genau die Ausfallform, gegen die das
// Werkzeug seine `note` schreibt.
function parseCloudFilesVM(args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };

  const entries = getArray(result, 'entries');
  if (entries) {
    const rows: KeyValueEntry[] = entries.map((raw) => {
      const name = getString(raw, 'name') ?? getString(raw, 'path') ?? '—';
      const isDirectory = getBoolean(raw, 'isDirectory');
      return { label: isDirectory ? `${name}/` : name, value: getString(raw, 'info') ?? '' };
    });
    const note = getString(result, 'note');
    if (note) rows.push({ label: 'Hinweis', value: note });
    if (rows.length === 0) {
      return { kind: 'text-note', text: 'Der Ordner ist leer.' };
    }
    return { kind: 'key-value', entries: rows, citations: [], markdown: null, imageUrl: null };
  }

  const connections = getArray(result, 'connections');
  if (connections) {
    if (connections.length === 0) {
      return {
        kind: 'text-note',
        text: getString(result, 'note') ?? productText('Keine Wolke verbunden.'),
      };
    }
    return {
      kind: 'key-value',
      entries: connections.map((raw) => ({
        label: getString(raw, 'label') ?? '—',
        value: getString(raw, 'host') ?? '',
      })),
      citations: [],
      markdown: null,
      imageUrl: null,
    };
  }

  const file = getString(result, 'file');
  if (file) {
    const count = getNumber(result, 'resultCount');
    const note = getString(result, 'note');
    const head = count != null ? `${file} gelesen (${count} Abschnitte)` : `${file} gelesen`;
    return { kind: 'text-note', text: note ? `${head} · ${note}` : head };
  }

  const note = getString(result, 'note');
  if (note) return { kind: 'text-note', text: note };
  return parseGenericFallback(args, result);
}

// atlassian: Listen (`issues`, `pages`, `projects`, `spaces`, `sites`) werden zu
// Zeilen, ein gelesener Vorgang/eine Seite zu einer Notiz; Fehler stehen in `error`.
function parseAtlassianVM(args: unknown, result: unknown): ToolResultVM {
  const error = getString(result, 'error');
  if (error) return { kind: 'text-note', text: error };

  const rows: KeyValueEntry[] = [];
  for (const raw of getArray(result, 'issues') ?? []) {
    rows.push({
      label: getString(raw, 'key') ?? '—',
      value: [getString(raw, 'summary'), getString(raw, 'status')].filter(Boolean).join(' · '),
    });
  }
  for (const raw of getArray(result, 'pages') ?? []) {
    rows.push({ label: getString(raw, 'title') ?? '—', value: getString(raw, 'excerpt') ?? '' });
  }
  for (const key of ['projects', 'spaces'] as const) {
    for (const raw of getArray(result, key) ?? []) {
      rows.push({ label: getString(raw, 'key') ?? '—', value: getString(raw, 'name') ?? '' });
    }
  }
  for (const raw of getArray(result, 'sites') ?? []) {
    rows.push({ label: getString(raw, 'name') ?? '—', value: getString(raw, 'url') ?? '' });
  }
  const note = getString(result, 'note');
  if (rows.length > 0) {
    if (note) rows.push({ label: 'Hinweis', value: note });
    return { kind: 'key-value', entries: rows, citations: [], markdown: null, imageUrl: null };
  }

  const title = getString(result, 'summary') ?? getString(result, 'title');
  if (title) {
    const head = getString(result, 'key') ? `${getString(result, 'key')}: ${title}` : title;
    return { kind: 'text-note', text: note ? `${head} · ${note}` : head };
  }
  const hinweis = getString(result, 'hinweis') ?? note;
  if (hinweis) return { kind: 'text-note', text: hinweis };
  return parseGenericFallback(args, result);
}

const DIP_SEARCH_URL = 'https://dip.bundestag.de/suche?term=';

function isoToDe(iso: string): string {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d.slice(0, 2)}.${m}.${y}` : iso;
}

/** Link auf das PDF, sonst auf die DIP-Suche nach der Ref (die Zitatliste braucht eine URL). */
function docHref(url: string | null, ref: string): string {
  return url && /^https?:\/\//.test(url) ? url : `${DIP_SEARCH_URL}${encodeURIComponent(ref)}`;
}

function parseBundestagCard(args: unknown, result: unknown): ToolResultVM {
  const card = getObject(result, 'uiCard');
  if (!card) return { kind: 'citations', citations: parseSearchCitations(result) };

  const entries: KeyValueEntry[] = [];
  const query = getString(card, 'query') ?? getString(args, 'query');
  const ref = getString(card, 'ref');
  if (ref) entries.push({ label: 'Familie von', value: ref });
  else if (query) entries.push({ label: 'Suche', value: query });
  for (const line of getArray(card, 'filter') ?? []) {
    if (typeof line !== 'string') continue;
    const at = line.indexOf(': ');
    entries.push(
      at > 0
        ? { label: line.slice(0, at), value: line.slice(at + 2) }
        : { label: 'Filter', value: line }
    );
  }
  // Zählmodus: Gesamtzahl und je Gruppe eine Zeile.
  const zaehlung = getObject(card, 'zaehlung');
  if (zaehlung) {
    const einheit = getString(zaehlung, 'einheit') ?? 'Treffer';
    entries.push({ label: 'Modus', value: 'Zählung' });
    const gesamtZahl = getNumber(zaehlung, 'gesamt');
    if (gesamtZahl != null) entries.push({ label: 'Gesamt', value: `${gesamtZahl} ${einheit}` });
    for (const g of getArray(zaehlung, 'gruppen') ?? []) {
      const label = getString(g, 'label');
      const n = getNumber(g, 'n');
      if (label && n != null) entries.push({ label, value: String(n) });
    }
    for (const h of getArray(zaehlung, 'hinweise') ?? []) {
      if (typeof h === 'string') entries.push({ label: 'Hinweis', value: h });
    }
  }
  const gesamt = getObject(card, 'gesamt');
  const vorgaenge = getNumber(gesamt, 'vorgaenge');
  const drucksachen = getNumber(gesamt, 'drucksachen');
  if (vorgaenge != null && drucksachen != null) {
    entries.push({
      label: 'Gefunden',
      value: `${vorgaenge} ${vorgaenge === 1 ? 'Vorgang' : 'Vorgänge'}, ${drucksachen} ${drucksachen === 1 ? 'Drucksache' : 'Drucksachen'}`,
    });
  }

  // Beratungsverlauf je Vorgang: eine Zeile je Beschluss, der Vorgang davor.
  for (const v of getArray(card, 'verfahren') ?? []) {
    const titel = getString(v, 'titel');
    if (titel) entries.push({ label: 'Verfahren', value: titel });
    for (const zeile of getArray(v, 'zeilen') ?? []) {
      if (typeof zeile === 'string') entries.push({ label: 'Verlauf', value: zeile });
    }
  }

  const citations = (getArray(card, 'dokumente') ?? []).map((doc, i) => {
    const ref = getString(doc, 'ref') ?? '';
    const datum = getString(doc, 'datum');
    const snippet = [ref, getString(doc, 'typ'), datum ? isoToDe(datum) : null]
      .filter(Boolean)
      .join(' · ');
    return {
      id: `bundestag-doc-${i}`,
      href: docHref(getString(doc, 'url'), ref),
      title: getString(doc, 'titel') || ref || 'Bundestagsdokument',
      ...(snippet ? { snippet } : {}),
      type: 'document' as const,
    };
  });
  return { kind: 'key-value', entries, citations, markdown: null, imageUrl: null };
}

function parseParlamentLesenCard(args: unknown, result: unknown): ToolResultVM {
  const card = getObject(result, 'uiCard');
  if (!card) return { kind: 'citations', citations: parseSearchCitations(result) };

  const entries: KeyValueEntry[] = [];
  const frage = getString(card, 'frage') ?? getString(args, 'frage');
  if (frage) entries.push({ label: 'Frage', value: frage });
  const fokus = getString(card, 'fokus') ?? getString(args, 'fokus');
  if (fokus) entries.push({ label: 'Fokus', value: fokus });
  const quelle = getString(card, 'quelle');
  if (quelle) entries.push({ label: 'Quelle', value: quelle.replace(/^Quelle:\s*/, '') });

  const citations = (getArray(card, 'gelesen') ?? []).map((doc, i) => {
    const ref = getString(doc, 'ref') ?? '';
    const n = getNumber(doc, 'aussagen') ?? 0;
    return {
      id: `parlament-lesen-doc-${i}`,
      href: docHref(getString(doc, 'url'), ref),
      title: getString(doc, 'titel') || ref || 'Bundestagsdokument',
      snippet: `${ref} · ${n} ${n === 1 ? 'belegte Aussage' : 'belegte Aussagen'}`,
      type: 'document' as const,
    };
  });
  for (const doc of getArray(card, 'nichtGelesen') ?? []) {
    const ref = getString(doc, 'ref') ?? '';
    const titel = getString(doc, 'titel');
    const grund = getString(doc, 'grund');
    entries.push({
      label: 'Nicht gelesen',
      value: [ref, titel, grund ? `(${grund})` : null].filter(Boolean).join(' · '),
    });
  }
  return { kind: 'key-value', entries, citations, markdown: null, imageUrl: null };
}

/** Karte des Werkzeugs `landtag`: Parlament, Suche, Filter, Trefferzahl, Hinweise, Lizenz-Quelle und die Dokumentliste. */
function parseLandtagCard(args: unknown, result: unknown): ToolResultVM {
  const card = getObject(result, 'uiCard');
  if (!card) return { kind: 'citations', citations: parseSearchCitations(result) };

  const entries: KeyValueEntry[] = [];
  const parlament = getString(card, 'parlament');
  if (parlament) entries.push({ label: 'Parlament', value: parlament });
  const query = getString(card, 'query') ?? getString(args, 'query');
  if (query) entries.push({ label: 'Suche', value: query });
  for (const line of getArray(card, 'filter') ?? []) {
    if (typeof line !== 'string') continue;
    const at = line.indexOf(': ');
    entries.push(
      at > 0
        ? { label: line.slice(0, at), value: line.slice(at + 2) }
        : { label: 'Filter', value: line }
    );
  }
  const gesamt = getNumber(card, 'gesamt');
  if (gesamt != null) {
    entries.push({ label: 'Gefunden', value: `${gesamt} Treffer` });
  }
  for (const h of getArray(card, 'hinweise') ?? []) {
    if (typeof h === 'string') entries.push({ label: 'Hinweis', value: h });
  }
  const quelle = getString(card, 'quelle');
  if (quelle) entries.push({ label: 'Quelle', value: quelle.replace(/^Quelle:\s*/, '') });

  const portal = getString(card, 'portal');
  const citations = (getArray(card, 'dokumente') ?? []).map((doc, i) => {
    const ref = getString(doc, 'ref') ?? '';
    const datum = getString(doc, 'datum');
    const snippet = [ref, getString(doc, 'typ'), datum ? isoToDe(datum) : null]
      .filter(Boolean)
      .join(' · ');
    return {
      id: `landtag-doc-${i}`,
      href: getString(doc, 'url') ?? portal ?? '',
      title: getString(doc, 'titel') || ref || 'Landtagsdokument',
      ...(snippet ? { snippet } : {}),
      type: 'document' as const,
    };
  });
  return { kind: 'key-value', entries, citations, markdown: null, imageUrl: null };
}

function parseBundestagRedenCard(args: unknown, result: unknown): ToolResultVM {
  const card = getObject(result, 'uiCard');
  if (!card) return { kind: 'citations', citations: parseSearchCitations(result) };

  const entries: KeyValueEntry[] = [];
  const thema = getString(card, 'thema') ?? getString(args, 'thema');
  if (thema) {
    const wortlaut = card['wortlaut'] === true;
    entries.push({ label: wortlaut ? 'Wortlaut' : 'Thema', value: thema });
  }
  for (const line of getArray(card, 'filter') ?? []) {
    if (typeof line !== 'string') continue;
    const at = line.indexOf(': ');
    entries.push(
      at > 0
        ? { label: line.slice(0, at), value: line.slice(at + 2) }
        : { label: 'Filter', value: line }
    );
  }

  const citations = (getArray(card, 'reden') ?? []).map((rede, i) => {
    const redner = getString(rede, 'redner') ?? 'Rede';
    const partei = getString(rede, 'partei');
    const protokoll = getString(rede, 'protokoll');
    const datum = getString(rede, 'datum');
    const snippet = [
      protokoll ? `Plenarprotokoll ${protokoll}` : null,
      datum ? isoToDe(datum) : null,
      getString(rede, 'top'),
    ]
      .filter(Boolean)
      .join(' · ');
    return {
      id: `bundestag-rede-${i}`,
      href: docHref(getString(rede, 'url'), protokoll ?? redner),
      title: partei ? `${redner} (${partei})` : redner,
      ...(snippet ? { snippet } : {}),
      type: 'document' as const,
    };
  });
  return { kind: 'key-value', entries, citations, markdown: null, imageUrl: null };
}

/** Only the note: what the page said is for the model, not for the card. */
function parseComputerUseVM(_args: unknown, result: unknown) {
  return {
    kind: 'text-note' as const,
    text: getString(result, 'note') ?? '',
  };
}

/** „Website“, the link page's name or „Visitenkarte“, from the outline `sites_lesen` returns. */
function pageForm(result: unknown): string {
  const page = (result as { page?: { format?: unknown } } | null)?.page;
  return siteFormLabel(readSiteFormat(page?.format));
}

function entry(name: UiToolName, kind: ToolViewKind, parse: ToolRegistryEntry['parse']) {
  return { meta: getToolMeta(name), kind, parse };
}

export const TOOL_REGISTRY: Record<UiToolName, ToolRegistryEntry> = {
  gruenerator_search: entry('gruenerator_search', 'citations', (_a, r) => ({
    kind: 'citations',
    citations: parseSearchCitations(r),
  })),
  gruenerator_docs_search: entry('gruenerator_docs_search', 'citations', (_a, r) => ({
    kind: 'citations',
    citations: parseSearchCitations(r),
  })),
  search_sources: entry('search_sources', 'citations', (_a, r) => ({
    kind: 'citations',
    citations: parseSearchCitations(r),
  })),
  search_user_content: entry('search_user_content', 'citations', (_a, r) => ({
    kind: 'citations',
    citations: parseSearchCitations(r),
  })),
  web_search: entry('web_search', 'citations', (_a, r) => ({
    kind: 'citations',
    citations: parseWebCitations(r),
  })),
  // Loop turns persist the lean { resultCount, sources } (no results array →
  // empty citation list on expand, same as loop web_search); single-pass turns
  // persist { results } which parses into a clickable Drucksachen list.
  // Persistente Karte: Suche, Filter, Gesamtzahlen und die Dokumentliste aus
  // `uiCard` (domainTools.ts). Alt-Ergebnisse ohne `uiCard` (Single-Pass,
  // früher gespeicherte Threads) fallen auf die Zitatliste zurück.
  bundestag: entry('bundestag', 'key-value', parseBundestagCard),
  parlament_lesen: entry('parlament_lesen', 'key-value', parseParlamentLesenCard),
  bundestag_reden: entry('bundestag_reden', 'key-value', parseBundestagRedenCard),
  landtag: entry('landtag', 'key-value', parseLandtagCard),
  // Gleiche Kartenform: `nationalrat` und `landtag` teilen die Ausführung.
  nationalrat: entry('nationalrat', 'key-value', parseLandtagCard),
  research: entry('research', 'markdown-report', (_a, r) => ({
    kind: 'markdown-report',
    ...parseResearchResult(r),
  })),
  gruenerator_examples_search: entry('gruenerator_examples_search', 'snippets', (_a, r) => ({
    kind: 'snippets',
    items: parseExamples(r),
  })),
  gruenerator_pressemitteilung_examples: entry(
    'gruenerator_pressemitteilung_examples',
    'press-examples',
    (_a, r) => ({ kind: 'press-examples', ...parsePressemitteilungExamples(r) })
  ),
  gruenerator_wahlpruefstein_examples: entry(
    'gruenerator_wahlpruefstein_examples',
    'snippets',
    (_a, r) => ({ kind: 'snippets', items: parseWahlpruefsteinExamples(r) })
  ),
  gruenerator_person_search: entry('gruenerator_person_search', 'person', (_a, r) => ({
    kind: 'person',
    ...parsePersonResult(r),
  })),
  scrape_url: entry('scrape_url', 'link-preview', parseLinkPreviewVM),
  generate_image: entry('generate_image', 'image', parseImageVM),
  edit_image: entry('edit_image', 'image', parseImageVM),
  recall_memory: entry('recall_memory', 'text-note', parseTextNoteVM),
  save_memory: entry('save_memory', 'text-note', parseTextNoteVM),
  memory: entry('memory', 'text-note', parseMemoryVM),
  search_chat_history: entry('search_chat_history', 'citations', (_a, r) => ({
    kind: 'citations',
    citations: parseSearchCitations(r),
  })),
  ask_human: entry('ask_human', 'interactive', () => ({ kind: 'interactive' })),
  run_python: entry('run_python', 'interactive', () => ({ kind: 'interactive' })),
  edit_document: entry('edit_document', 'text-note', parseEditDocumentVM),
  edit_current_sharepic: entry('edit_current_sharepic', 'text-note', parseEditSharepicVM),
  read_sharepic: entry('read_sharepic', 'text-note', parseReadSharepicVM),
  edit_sharepic: entry('edit_sharepic', 'text-note', parseEditSharepicLoopVM),
  read_sheet: entry('read_sheet', 'text-note', parseReadSheetVM),
  edit_sheet: entry('edit_sheet', 'text-note', parseArtifactEditVM),
  read_presentation: entry('read_presentation', 'text-note', parseReadPresentationVM),
  edit_presentation: entry('edit_presentation', 'text-note', parseArtifactEditVM),
  read_explainable: entry('read_explainable', 'text-note', parseReadExplainableVM),
  edit_explainable: entry('edit_explainable', 'text-note', parseArtifactEditVM),
  read_document: entry('read_document', 'text-note', parseReadDocumentVM),
  edit_document_text: entry('edit_document_text', 'text-note', parseEditDocumentTextVM),
  mcp_tool: entry('mcp_tool', 'key-value', parseGenericFallback),
  // Freigabe-Karte, keine Werkzeugausgabe: gerendert von ToolGrantCard (Web)
  // bzw. dem gleichnamigen Zweig in Mobiles ToolCallPart.
  mcp_tool_grant: entry('mcp_tool_grant', 'interactive', () => ({ kind: 'interactive' })),
  find_content: entry('find_content', 'citations', parsePersonalDataVM),
  documents: entry('documents', 'citations', parsePersonalDataVM),
  boards_tasks: entry('boards_tasks', 'citations', parsePersonalDataVM),
  groups: entry('groups', 'citations', parseGroupsVM),
  media: entry('media', 'citations', parsePersonalDataVM),
  notebooks: entry('notebooks', 'citations', parseNotebooksVM),
  notebook_quellen: entry('notebook_quellen', 'citations', parseNotebookSourcesVM),
  read_pdf_form: entry('read_pdf_form', 'key-value', parsePdfFormReadVM),
  // The filled file itself renders in the compute card (fileAssets); the tool
  // card only reports what happened.
  fill_pdf_form: entry('fill_pdf_form', 'text-note', parsePdfFormFillVM),
  reisekosten_abrechnung: entry('reisekosten_abrechnung', 'text-note', parseReisekostenVM),
  reisekosten_abrechnungen: entry('reisekosten_abrechnungen', 'text-note', parseReisekostenLesenVM),
  // The audio file itself renders in the compute card (fileAssets); the tool
  // card only reports what was made.
  vertonen: entry('vertonen', 'text-note', parseVertonenVM),
  // The gallery itself renders from `custom.vorlagenSuggestions`.
  vorlagen_vorschlagen: entry('vorlagen_vorschlagen', 'text-note', parseVorlagenVM),
  check_sharepic: entry('check_sharepic', 'text-note', parseCheckSharepicVM),
  browser_action: entry('browser_action', 'text-note', parseComputerUseVM),
  // The numbers render in the compute card (`compute` SSE event); the step
  // card only carries the error or the raw output.
  tabelle_auswerten: entry('tabelle_auswerten', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'ergebnis') ?? '',
  })),
  // Like tabelle_auswerten: the numbers render in the compute card; the step
  // card carries the error or the one-line summary.
  rechnen: entry('rechnen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'zusammenfassung') ?? '',
  })),
  cloud_files: entry('cloud_files', 'key-value', parseCloudFilesVM),
  atlassian: entry('atlassian', 'key-value', parseAtlassianVM),
  text_uebersetzen: entry('text_uebersetzen', 'text-note', parseTranslationVM),
  recurring_tasks: entry('recurring_tasks', 'citations', parseRecurringTasksVM),
  user_agents: entry('user_agents', 'citations', parseUserAgentsVM),
  recipes: entry('recipes', 'citations', parseRecipesVM),

  // --- Loop-catalog tools, previously falling through to the raw-name pill ---
  rezept_laden: entry('rezept_laden', 'text-note', parseRecipeVM),
  methode_laden: entry('methode_laden', 'text-note', parseRecipeVM),
  sharepic: entry('sharepic', 'text-note', parseSharepicVM),
  sharepic_edit: entry('sharepic_edit', 'text-note', parseSharepicEditVM),
  create_document: entry('create_document', 'text-note', parseArtifactCreatedVM),
  create_presentation: entry('create_presentation', 'text-note', parseArtifactCreatedVM),
  create_sheet: entry('create_sheet', 'text-note', parseArtifactCreatedVM),
  create_pdf: entry('create_pdf', 'key-value', parsePdfCreatedVM),
  create_explainable: entry('create_explainable', 'text-note', parseArtifactCreatedVM),
  create_board: entry('create_board', 'text-note', parseBoardCreatedVM),
  read_artifact: entry('read_artifact', 'text-note', parseReadArtifactVM),
  search_threads: entry('search_threads', 'citations', parsePersonalDataVM),
  umfragen: entry('umfragen', 'text-note', parseTextNoteVM),
  briefing_lesen: entry('briefing_lesen', 'citations', parsePersonalDataVM),
  social_posts_lesen: entry('social_posts_lesen', 'citations', parsePersonalDataVM),
  friend_einstellungen: entry('friend_einstellungen', 'text-note', parseTextNoteVM),
  product_knowledge: entry('product_knowledge', 'text-note', parseTextNoteVM),
  summarize: entry('summarize', 'text-note', parseTextNoteVM),
  // The four below report through the status line and draw no card at all
  // (SEARCH_PROGRESS_TOOLS); the entries exist so a reload still resolves a
  // label, and so the drift guard stays total.
  abgeordnetenwatch: entry('abgeordnetenwatch', 'citations', (_a, r) => ({
    kind: 'citations',
    citations: parseSearchCitations(r),
  })),
  dokumente_lesen: entry('dokumente_lesen', 'citations', (_a, r) => ({
    kind: 'citations',
    citations: parseSearchCitations(r),
  })),
  expand_attachment: entry('expand_attachment', 'citations', (_a, r) => ({
    kind: 'citations',
    citations: parseSearchCitations(r),
  })),
  bild_ansehen: entry('bild_ansehen', 'citations', (_a, r) => ({
    kind: 'citations',
    citations: parseSearchCitations(r),
  })),
  // Never the result's `hinweis` — it is addressed to the model, not the reader.
  meine_inhalte_laden: entry('meine_inhalte_laden', 'text-note', () => ({
    kind: 'text-note',
    text: 'Eigene Inhalte freigeschaltet',
  })),
  website_erkunden: entry('website_erkunden', 'text-note', parseTextNoteVM),
  website_werkzeug_laden: entry('website_werkzeug_laden', 'text-note', () => ({
    kind: 'text-note',
    text: 'Website-Werkzeug freigeschaltet',
  })),
  mcp_werkzeuge_suchen: entry('mcp_werkzeuge_suchen', 'text-note', () => ({
    kind: 'text-note',
    text: 'Weitere Werkzeuge freigeschaltet',
  })),
  parlament_werkzeuge_laden: entry('parlament_werkzeuge_laden', 'text-note', () => ({
    kind: 'text-note',
    text: 'Parlamentswerkzeuge freigeschaltet',
  })),
  // Loop-Ergebnisse sind schlank ({ resultCount, sources }); die Zitate stehen unter der Antwort.
  antragsgruen: entry('antragsgruen', 'citations', (_a, r) => ({
    kind: 'citations',
    citations: parseSearchCitations(r),
  })),
  antragsgruen_lesen: entry('antragsgruen_lesen', 'citations', (_a, r) => ({
    kind: 'citations',
    citations: parseSearchCitations(r),
  })),
  antragsgruen_auswerten: entry('antragsgruen_auswerten', 'citations', (_a, r) => ({
    kind: 'citations',
    citations: parseSearchCitations(r),
  })),
  // Nur Prüfung und Karte; angelegt wird erst nach der Bestätigung.
  antragsgruen_seite_anlegen: entry('antragsgruen_seite_anlegen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? 'Bestätigung angefordert',
  })),
  antragsgruen_tagesordnung: entry('antragsgruen_tagesordnung', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text:
      getString(r, 'error') ??
      (getString(r, 'note') ? 'Bestätigung angefordert' : 'Tagesordnung gelesen'),
  })),
  antragsgruen_antrag_stellen: entry('antragsgruen_antrag_stellen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? 'Bestätigung angefordert',
  })),
  antragsgruen_seite_lesen: entry('antragsgruen_seite_lesen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text:
      getString(r, 'error') ??
      (getString(r, 'titel') ? `Antrag „${getString(r, 'titel')}" gelesen` : 'Anträge gelesen'),
  })),
  antragsgruen_werkzeuge_laden: entry('antragsgruen_werkzeuge_laden', 'text-note', () => ({
    kind: 'text-note',
    text: 'Antragsgrün-Werkzeuge freigeschaltet',
  })),
  nuudel_werkzeuge_laden: entry('nuudel_werkzeuge_laden', 'text-note', () => ({
    kind: 'text-note',
    text: 'nuudel-Werkzeuge freigeschaltet',
  })),
  nuudel_umfrage_anlegen: entry('nuudel_umfrage_anlegen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text:
      getString(r, 'error') ??
      (getString(r, 'teilnahme_link')
        ? `Umfrage „${getString(r, 'titel') ?? ''}" angelegt: ${getString(r, 'teilnahme_link')}`
        : 'Umfrage angelegt'),
  })),
  nuudel_umfrage_lesen: entry('nuudel_umfrage_lesen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text:
      getString(r, 'error') ??
      (getString(r, 'titel')
        ? `Ergebnis von „${getString(r, 'titel')}" gelesen`
        : 'Umfrage gelesen'),
  })),
  nuudel_umfrage_bearbeiten: entry('nuudel_umfrage_bearbeiten', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text:
      getString(r, 'error') ??
      (getString(r, 'titel') ? `Umfrage „${getString(r, 'titel')}" geändert` : 'Umfrage geändert'),
  })),
  nuudel_umfrage_loeschen: entry('nuudel_umfrage_loeschen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text:
      getString(r, 'error') ??
      (getString(r, 'titel') ? `Umfrage „${getString(r, 'titel')}" gelöscht` : 'Umfrage gelöscht'),
  })),
  terminumfragen_werkzeuge_laden: entry('terminumfragen_werkzeuge_laden', 'text-note', () => ({
    kind: 'text-note',
    text: `${SCHEDULE_POLL_COPY.plural} freigeschaltet`,
  })),
  terminumfragen_lesen: entry('terminumfragen_lesen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'note') ?? `${SCHEDULE_POLL_COPY.plural} gelesen`,
  })),
  terminumfrage_anlegen: entry('terminumfrage_anlegen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'note') ?? `${SCHEDULE_POLL_COPY.name} angelegt`,
  })),
  terminumfrage_bearbeiten: entry('terminumfrage_bearbeiten', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'note') ?? `${SCHEDULE_POLL_COPY.name} geändert`,
  })),
  terminumfrage_antworten: entry('terminumfrage_antworten', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'note') ?? 'Antwort eingetragen',
  })),
  terminumfrage_kalender_abgleichen: entry(
    'terminumfrage_kalender_abgleichen',
    'text-note',
    (_a, r) => ({
      kind: 'text-note',
      text: getString(r, 'error') ?? getString(r, 'note') ?? 'Kalender abgeglichen',
    })
  ),
  terminumfrage_teilen: entry('terminumfrage_teilen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'note') ?? `${SCHEDULE_POLL_COPY.name} geteilt`,
  })),
  terminumfrage_festlegen: entry('terminumfrage_festlegen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'note') ?? 'Termin festgelegt',
  })),
  terminumfrage_loeschen: entry('terminumfrage_loeschen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'note') ?? `${SCHEDULE_POLL_COPY.name} gelöscht`,
  })),
  meetings_werkzeuge_laden: entry('meetings_werkzeuge_laden', 'text-note', () => ({
    kind: 'text-note',
    text: 'Kalender und Meetings freigeschaltet',
  })),
  kalender_lesen: entry('kalender_lesen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'note') ?? 'Kalender gelesen',
  })),
  meetings_lesen: entry('meetings_lesen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'note') ?? 'Meeting gelesen',
  })),
  meeting_aufgaben_uebernehmen: entry('meeting_aufgaben_uebernehmen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'note') ?? 'Aufgaben übernommen',
  })),
  meeting_teilen: entry('meeting_teilen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'note') ?? 'Meeting geteilt',
  })),
  termin_anlegen: entry('termin_anlegen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'note') ?? 'Termin angelegt',
  })),
  termin_bearbeiten: entry('termin_bearbeiten', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'note') ?? 'Termin geändert',
  })),
  termin_loeschen: entry('termin_loeschen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'note') ?? 'Termin gelöscht',
  })),
  sites_werkzeuge_laden: entry('sites_werkzeuge_laden', 'text-note', () => ({
    kind: 'text-note',
    text: 'Sites-Werkzeuge freigeschaltet',
  })),
  sites_lesen: entry('sites_lesen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text:
      getString(r, 'error') ??
      (getString(r, 'subdomain')
        ? `${pageForm(r)} „${getString(r, 'subdomain')}" gelesen`
        : 'Websites gelesen'),
  })),
  site_anlegen: entry('site_anlegen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text:
      getString(r, 'error') ??
      (getString(r, 'editor_link')
        ? `Website „${getString(r, 'titel') ?? ''}" angelegt: ${getString(r, 'editor_link')}`
        : 'Website angelegt'),
  })),
  site_form_anlegen: entry('site_form_anlegen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text:
      getString(r, 'error') ??
      (getString(r, 'status') === 'wartet_auf_auswahl'
        ? 'Wartet auf deine Auswahl'
        : getString(r, 'editor_link')
          ? `${siteFormLabel(readSiteFormat({ kind: getString(r, 'form'), design: getString(r, 'design') }))} „${getString(r, 'titel') ?? ''}" angelegt: ${getString(r, 'editor_link')}`
          : 'Seite angelegt'),
  })),
  site_skizze: entry('site_skizze', 'text-note', () => ({
    kind: 'text-note',
    text: 'Skizze ergänzt',
  })),
  site_bearbeiten: entry('site_bearbeiten', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'note') ?? getString(r, 'error') ?? 'Website geändert',
  })),
  site_neu_aufbauen: entry('site_neu_aufbauen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'note') ?? getString(r, 'error') ?? 'Startseite neu aufgebaut',
  })),
  site_veroeffentlichen: entry('site_veroeffentlichen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'note') ?? 'Website veröffentlicht',
  })),
  blog_lesen: entry('blog_lesen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text:
      getString(r, 'error') ??
      (getString(r, 'titel') ? `Artikel „${getString(r, 'titel')}" gelesen` : 'Blog gelesen'),
  })),
  blog_artikel_schreiben: entry('blog_artikel_schreiben', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'note') ?? getString(r, 'error') ?? 'Artikel gespeichert',
  })),
  blog_artikel_veroeffentlichen: entry('blog_artikel_veroeffentlichen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'note') ?? 'Artikel veröffentlicht',
  })),
  blog_artikel_loeschen: entry('blog_artikel_loeschen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'note') ?? 'Artikel gelöscht',
  })),
  chatbot_lesen: entry('chatbot_lesen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? 'Chatbot gelesen',
  })),
  chatbot_einrichten: entry('chatbot_einrichten', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'note') ?? getString(r, 'error') ?? 'Chatbot gespeichert',
  })),
  chatbot_entfernen: entry('chatbot_entfernen', 'text-note', (_a, r) => ({
    kind: 'text-note',
    text: getString(r, 'error') ?? getString(r, 'note') ?? 'Chatbot entfernt',
  })),
};

/** Lookup that degrades gracefully for unregistered tool names. */
export function resolveToolEntry(toolName: string): ToolRegistryEntry {
  const known = UI_TOOL_NAMES.safeParse(toolName);
  if (known.success) return TOOL_REGISTRY[known.data];
  return { meta: getToolMeta(toolName), kind: 'key-value', parse: parseGenericFallback };
}
