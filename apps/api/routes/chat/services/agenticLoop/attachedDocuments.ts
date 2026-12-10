/**
 * Die Dokumente, die an DIESEN Turn hängen — und die zwei Wege, an ihren Inhalt
 * zu kommen. Eine Stelle, weil Seed und Werkzeug dieselbe Frage stellen: der
 * Seed erdet den Turn vorab, `dokumente_lesen` lässt den Planer nachfassen.
 * Liefen sie über getrennte Filter, könnte das Werkzeug Dokumente sehen, die
 * der Seed nicht abgerufen hat (oder umgekehrt) — und niemandem fiele es auf.
 *
 * Der Grund, dass es diese Datei überhaupt gibt, steht in
 * `contextEnrichmentService.ts` an `SMALL_DOC_VECTORIZATION_THRESHOLD`: oberhalb
 * der Schwelle wird der Anhang vektorisiert und `attachmentContext` genullt.
 * `searchNode` kennt den Abrufweg dafür (Dokument-Chat-Suche), der agentische
 * Loop kannte ihn nicht. Live am 23.08.2026: ein 21.785-Zeichen-PDF, Frage
 * „fasse das pdf zusammen", und der Planer beantwortete sie aus `media` und
 * `find_content` — mit einem fremden Konto-Dokument.
 */
import { searchScopedDocuments } from '../../../../agents/langgraph/ChatGraph/nodes/agentNotebookScope.js';
import {
  executeMultiDocFanout,
  type MultiDocFanoutResult,
} from '../../../../agents/langgraph/ChatGraph/nodes/searchNode.js';
import { COLLECTION_MAP } from '../../../../config/collectionMap.js';
import { loadPriorityLookup } from '../../../../services/notebook/resolvePriorities.js';
import { createLogger } from '../../../../utils/logger.js';
import { attachedPageUrls } from '../../agents/namedPages.js';
import { wholeDocumentSkipsRetrieval } from '../wholeDocument.js';

import { isLoopRerankEnabled } from './flags.js';

import type {
  ChatGraphState,
  DocumentSource,
  DocumentSourceKind,
  SearchResult,
} from '../../../../agents/langgraph/ChatGraph/types.js';

const log = createLogger('attachedDocuments');

export const ATTACHED_DOCS_TOOL = 'dokumente_lesen';

/**
 * Die Zahlen der Volltext-Scheibe (`abschnitt`). Geschnitten wird sie in
 * `attachedDocumentTools.ts` mit `sliceSource`, derselben Funktion wie
 * `seite` — deshalb stehen die Zahlen in `notebookSources` und hier nur als
 * Re-Export.
 *
 * - `SLICE_DEFAULT_CHARS`: was ein `abschnitt`-Aufruf ohne eigene Angabe
 *   bekommt. Übernommen von Open WebUIs `view_file`
 *   (`VIEW_FILE_DEFAULT_MAX_CHARS`) — groß genug, dass ein Kapitel am Stück
 *   ankommt, klein genug, dass drei Aufrufe noch in jede Lane passen.
 * - `SLICE_REGISTER_CHARS`: was wirklich beim Modell ankommt, die Kappung in
 *   `sourceRegistry.register`. Sie BESTIMMT die Obergrenze der Scheibe — eine
 *   Scheibe, die grösser ist als das, was registriert wird, verliert
 *   stillschweigend ihr Ende.
 * - `SLICE_MAX_CHARS`: Obergrenze je Aufruf, vom Registrierungs-Deckel
 *   ABGELEITET (minus Platz für den Wegweiser). Stand sie darüber (40.000 gegen
 *   12.000), schnitt `applyContextCap` den Rest ab: das Modell bekam 12k Text,
 *   läse im Wegweiser aber „Zeichen 0–40000" und übersprünge beim Weiterlesen
 *   still 28k.
 */
export {
  SLICE_DEFAULT_CHARS,
  SLICE_MAX_CHARS,
  SLICE_REGISTER_CHARS,
} from '../../../../services/notebook/notebookSources.js';

/**
 * Wie viel von einer PASSAGENSUCHE über die angehängten Dokumente beim Modell
 * ankommt — für den Vorab-Abruf und für `dokumente_lesen` im Suchmodus.
 *
 * Über dem Standardmass von 1500, weil ein angehängtes Dokument kein Suchtreffer
 * unter vielen ist: es ist das, wonach gefragt wurde, und es steht meist allein.
 * 1500 reichen nach dem Anheben des Ausschnitts (`CONTENT_MAX_EXCERPT_LENGTH`)
 * für genau EINEN ganzen Chunk — der Deckel tauschte damit Breite gegen Tiefe,
 * statt beides zu geben. 6000 sind rund vier ganze Chunks.
 *
 * Live am 24.08.2026 ist genau die Breite ausgefallen: die Frage nach den
 * Löschfristen brauchte die Tabelle auf Seite 5 UND den Abschnitt „Allgemeiner
 * Hinweis zur Löschung" auf Seite 4; die Antwort nannte vier Fristen. Der
 * Nenner „von zehn", der hier stand, war falsch gezählt: die Quelle führt ACHT
 * Tabellenzeilen und im Fliesstext davor vier weitere Fristen.
 *
 * Nachgemessen mit 6000 am selben Dokument (Testinstanz, 24.08.2026, 20:27):
 * acht von acht Tabellenzeilen plus alle vier aus dem Fliesstext — und das,
 * obwohl der Deckel 52 % wegschnitt (12 532 → 6000). Beide Stellen kamen durch,
 * weil die verfeinerte Anfrage („Löschfristen", Top-Score 0.813 gegen 0.703 im
 * Zusammenfassungs-Turn) die richtigen Chunks nach oben sortierte, BEVOR
 * gekappt wurde. Die Breite trägt also — aber sie trägt auf der Sortierung.
 * Wer den Deckel senkt, nimmt nicht Zeichen weg, sondern der Rangfolge ihren
 * Spielraum, und der Ausfall sieht dann wieder aus wie ein Modellfehler.
 *
 * Unter der ausdrücklichen Nachlese (`SLICE_REGISTER_CHARS`, 12 000) — die liest
 * das Modell auf Ansage, hier ruft ungefragt der Seed. Drei Anhänge kommen auf
 * 18 000 und bleiben damit im Blockbudget von 38 000 (`sourceRegistry`), das
 * darüber ohnehin klassenbewusst schrumpft.
 */
export const ATTACHED_DOC_SNIPPET_CHARS = 6_000;

/**
 * Auf welchem Weg der Loop eine gewählte oder angehängte Quellart liest.
 *
 * - `qdrant_docs`: Vorab-Abruf und `dokumente_lesen`/`summarize`, die per
 *   Dokument-Id aus Qdrant lesen.
 * - `cloud`: Vorab-Abruf per Download (`seedAttachedCloudFiles`), nachgelesen
 *   über `cloud_files`. NICHT `qdrant_docs`: die Modi von `dokumente_lesen`
 *   können eine Wolke- oder Connect-Datei nicht lesen (#5264, #5266).
 * - `notebook`: eigene Werkzeuge; vorab gelesen nur im Tabellen-Turn.
 * - `prompt`: steht schon im Prompt, kein Abruf.
 *
 * Bis #5266 entschieden vier Stellen getrennt, welches Material ein Turn trägt
 * (Allowlist, drei Seed-Filter, Montage, Erzwingen des ersten Aufrufs), und jede
 * neue Anhangsart brauchte vier Patches — vergass einer davon die Art, kam sie
 * im Loop still nicht mehr beim Modell an. Die Tabelle ist vollständig über
 * `DocumentSourceKind`: eine neue Art kompiliert erst mit einem Eintrag hier.
 */
type MaterialReader = 'qdrant_docs' | 'cloud' | 'notebook' | 'prompt';

const READER_BY_KIND = {
  document: 'qdrant_docs',
  document_chat: 'qdrant_docs',
  doc_mention: 'qdrant_docs',
  system_document: 'qdrant_docs',
  wolke: 'cloud',
  connect: 'cloud',
  notebook: 'notebook',
  attachment: 'prompt',
  current_doc: 'prompt',
} as const satisfies Record<DocumentSourceKind, MaterialReader>;

/** Das Material eines Loop-Turns, gruppiert nach Leseweg. */
export interface TurnMaterial {
  qdrantDocs: DocumentSource[];
  cloudFiles: DocumentSource[];
  notebooks: DocumentSource[];
  /** Die @link-Seiten (`attachedPageUrls`) — keine `DocumentSource`, sie kommen über `webpageUrls`. */
  pageUrls: string[];
}

/**
 * Die eine Antwort auf „welches Material trägt dieser Turn?" — für den
 * Vorab-Abruf und die Montage von `dokumente_lesen`/`summarize`.
 */
export function resolveTurnMaterial(state: ChatGraphState): TurnMaterial {
  // Ein Ganzdokument-Turn hat sein Material ganz im Prompt (wholeDocument.ts):
  // kein Vorab-Abruf, kein `dokumente_lesen`/`summarize` dafür.
  // Live-Test 06.11.2026: ohne das erzwang `material_order` eine Planer-Runde
  // für `dokumente_lesen`, obwohl der Schreiber die 68k Zeichen schon hatte.
  const skip = wholeDocumentSkipsRetrieval(state.wholeDocument, state.threadAttachments ?? []);
  return {
    qdrantDocs: sourcesReadBy(state, 'qdrant_docs').filter((s) => !skip.has(s.id)),
    cloudFiles: sourcesReadBy(state, 'cloud'),
    notebooks: sourcesReadBy(state, 'notebook'),
    pageUrls: attachedPageUrls(state),
  };
}

function sourcesReadBy(state: ChatGraphState, reader: MaterialReader): DocumentSource[] {
  return (state.documentSources ?? []).filter((s) => READER_BY_KIND[s.kind] === reader);
}

/**
 * Die Werkzeuge, mit denen der Planer das Material dieses Turns nachlesen kann
 * — der Aufrufer filtert auf das, was montiert ist. Eine Connect-Datei hat im
 * Loop kein Lesewerkzeug; sie erreicht nur über den Vorab-Abruf den Schreiber.
 */
export function materialReaderTools(material: TurnMaterial): string[] {
  return [
    ...(material.qdrantDocs.length > 0 ? [ATTACHED_DOCS_TOOL] : []),
    ...(material.cloudFiles.some((s) => s.kind === 'wolke') ? ['cloud_files'] : []),
    ...(material.pageUrls.length > 0 ? ['scrape_url'] : []),
    ...(material.notebooks.length > 0 ? ['notebook_quellen'] : []),
  ];
}

/**
 * Welche der normalisierten Dokumentquellen dieses Turns wirklich ein
 * angehängtes Dokument sind — die `qdrant_docs`-Gruppe von `resolveTurnMaterial`.
 *
 * Bewusst enger als `retrievableDocSources` in `searchNode`: dort gehören
 * `notebook`, `wolke` und `connect` dazu, weil der Einzelpfad sie über denselben
 * Fan-out bedient. Im Loop haben die drei ihre eigenen Wege — sie hier
 * mitzunehmen hieße, jeden Notebook-Turn ungefragt eine zweite Suche zahlen zu
 * lassen. Ein aus dem Notebook-Reader übergebenes Dokument (`system_document`
 * bzw. `document` mit `ownerUserId`) ist dagegen ein angehängtes Dokument: die
 * Person hat genau dieses eine gewählt.
 */
export function retrievableAttachedSources(state: ChatGraphState): DocumentSource[] {
  return sourcesReadBy(state, 'qdrant_docs');
}

/** Die Abfrage, mit der ohne Zutun des Modells in den Anhängen gesucht wird. */
export function attachedDocsQuery(state: ChatGraphState): string {
  return (state.searchQuery || state.lastUserTextNoMentions || '').trim();
}

/**
 * Fan-out über die angehängten Dokumente. Dünne Hülle um
 * `executeMultiDocFanout` — der Wert liegt darin, dass Seed und Werkzeug
 * garantiert dieselbe Quellenliste und dieselbe Budgetteilung benutzen
 * (`max(3, ⌊12/N⌋)` je Dokument).
 *
 * Anders als Open WebUI (globales `RAG_TOP_K`, Default 3) und LobeHub (flaches
 * `LIMIT topK` über den ganzen Chunk-Pool) kann bei uns keine dichtere Datei die
 * anderen aus dem Ergebnis verdrängen — deshalb geht der Weg über den Fan-out
 * und nicht über eine einzelne Suche mit `documentIds`-Filter.
 */
export async function retrieveAttachedDocuments(
  state: ChatGraphState,
  query: string,
  /** `contentType`: nur der Vorab-Abruf reicht die Art des Turns durch — ein
   *  Werkzeugaufruf des Modells sucht mit dem, was das Modell angibt. */
  opts?: { sources?: DocumentSource[]; contentType?: readonly string[] }
): Promise<SearchResult[]> {
  const sources = opts?.sources ?? retrievableAttachedSources(state);
  if (sources.length === 0 || !query) return [];

  // Der einzige Abrufweg im Chat, bei dem nach der Gruppierung keine zweite
  // Rerank-Stufe mehr kommt: der Einzelpfad fährt `rerankNode`, Notebook und
  // Recherche reranken auf Dokumentebene — hier steht danach nur EIN Dokument
  // (siehe `BaseSearchService.groupAndRankHybridResults`), eine zweite Stufe
  // brächte also nichts. Das ist NICHT dasselbe wie „kein Cross-Encoder": der
  // hier gesetzte `rerankChunks` bewertet CHUNKS vor der Gruppierung
  // (`scoreChunksByCrossEncoder`, bis zu 30 je Dokument) und greift, sobald der
  // Aufruf tatsächlich ankommt. Bis 03e297cca4 kam er nicht an — der Validator
  // (`DocumentSearchService.search`) liess `rerankChunks` in den geschachtelten
  // Optionen stillschweigend fallen, seit #2816. Deshalb hinter demselben Flag
  // wie der Loop-Suchpfad: sonst würde dieser Bugfix den Anhang-Pfad
  // unbemerkt vom „nie gemessen" in den vollen Produktionsbetrieb schalten.
  const fanout: MultiDocFanoutResult = await executeMultiDocFanout(
    query,
    sources,
    state.agentConfig,
    {
      ...(isLoopRerankEnabled() && { rerankChunks: true }),
      ...(opts?.contentType && { contentType: opts.contentType }),
    }
  );
  const flat = Object.values(fanout.perSourceResults).flat();
  // Ein eigenes Notebook hat keine Sammlung, der Fan-out findet darin nichts.
  // Gesucht wird es über seine aufgelösten Dateien, wie im Einzelpfad.
  const notebookDocIds = state.notebookDocumentIds ?? [];
  if (
    notebookDocIds.length > 0 &&
    sources.some((s) => s.kind === 'notebook' && !s.collectionIds?.length)
  ) {
    flat.push(
      ...(await searchScopedDocuments({
        query,
        userId: state.agentConfig.userId ?? undefined,
        documentIds: notebookDocIds,
        documentNotebookIds: state.documentNotebookIds,
      }).catch((err: unknown) => {
        // Ein Ausfall hier kostet die Notebook-Passagen, nicht die übrigen Quellen.
        log.warn(`[Agentic] Suche im eigenen Notebook fehlgeschlagen: ${String(err)}`);
        return [];
      }))
    );
  }
  flat.sort((a, b) => (b.relevance || 0) - (a.relevance || 0));
  return withDocumentLengths(
    await withSourcePriorities(flat, state),
    state.agentConfig.userId ?? null
  );
}

/**
 * Stempelt die Stufe an, die eine Passage in ihrem Notebook hat — Datei im
 * eigenen Notebook (`documentNotebookIds`), Kategorie im LV-Notebook (über die
 * System-Sammlung des Treffers). Die Quellenzeile zeigt sie als
 * `[maßgeblich]`/`[nachrangig]`; ein Lesefehler kostet nur die Stufe.
 */
async function withSourcePriorities(
  results: SearchResult[],
  state: ChatGraphState
): Promise<SearchResult[]> {
  const notebookOf = (r: SearchResult) =>
    r.documentId ? state.documentNotebookIds?.[r.documentId] : undefined;
  const systemOf = (r: SearchResult) =>
    r.collectionId ? COLLECTION_MAP[r.collectionId]?.systemId : undefined;
  const collections = new Map<string, boolean>();
  for (const r of results) {
    const notebook = notebookOf(r);
    const system = systemOf(r);
    if (notebook) collections.set(notebook, false);
    else if (system) collections.set(system, true);
  }
  if (collections.size === 0) return results;
  const lookup = await loadPriorityLookup(
    [...collections].map(([id, isSystem]) => ({ id, isSystem }))
  );
  return results.map((r) => {
    const priority = lookup({
      collection_id: notebookOf(r) ?? systemOf(r),
      document_id: r.documentId ?? '',
      content_type: r.contentType ?? null,
    });
    return priority === 'high' || priority === 'low' ? { ...r, priority } : r;
  });
}

/**
 * Stempelt an jede Passage die Länge ihres ganzen Dokuments (`totalChars`), damit
 * die Quellenzeile sagen kann, wie viel davon gezeigt ist (#6103). Ein Abruf
 * zeigt die besten Passagen, nie das ganze Dokument — ohne die Länge hielte das
 * Modell sie für alles, was drinsteht. Eine Abfrage für alle Treffer; ein
 * Fehler hier kostet nur den Vermerk, nie die Passagen.
 */
async function withDocumentLengths(
  results: SearchResult[],
  userId: string | null
): Promise<SearchResult[]> {
  const ids = [...new Set(results.map((r) => r.documentId).filter((id): id is string => !!id))];
  if (!userId || ids.length === 0) return results;
  try {
    const { getPostgresInstance } =
      await import('../../../../database/services/PostgresService.js');
    const rows = await getPostgresInstance().query<{ id: string; n: number | null }>(
      'SELECT id, length(markdown_content) AS n FROM documents WHERE id = ANY($1::uuid[]) AND user_id = $2 AND deleted_at IS NULL',
      [ids.filter((id) => UUID_PATTERN.test(id)), userId]
    );
    const lengths = new Map(
      rows.filter((r) => (r.n ?? 0) > 0).map((r) => [String(r.id), Number(r.n)])
    );
    return results.map((r) => {
      const total = r.documentId ? lengths.get(r.documentId) : undefined;
      return total ? { ...r, totalChars: total } : r;
    });
  } catch {
    return results;
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
