/**
 * Die Quellen EINES Notebooks — auflisten, öffnen, gliedern, lesen, Passagen
 * finden. Die Naht unter dem Werkzeug `notebook_quellen`
 * (`routes/chat/agents/notebookSourceTools.ts`).
 *
 * Reine Funktionen mit hereingereichten Deps, damit der Test ohne Postgres und
 * Qdrant läuft.
 *
 * DIE Zugriffsregel: gelesen wird eine Quelle nur über
 * `resolveSourceInNotebook` — Lesezugriff aufs Notebook UND Mitgliedschaft der
 * Quelle darin. Erst dann liest `readSourceText` mit der user_id der
 * EIGENTÜMER*IN (die Chunks tragen deren user_id); so werden geteilte
 * Notebooks lesbar, ohne dass der user_id-Filter in `documentRetrieval` fällt.
 */
import { applyContextCap } from '../../utils/contextCap.js';
import { SENTENCE_OVERLAP_CHARS } from '../document-services/TextChunker/chunkPostProcessing.js';
import { buildPageRangesFromRaw } from '../document-services/TextChunker/pageMarkerProcessing.js';
import { projectSharedContentIdsSql } from '../groups/projectSharedContent.js';
import { resolveWolkeDisplayUrl } from '../scrapers/utils/wolkeShareSecrets.js';
import { uploadCopyKey } from '../search/SearchResultProcessor.js';

import { type rerankNotebookResults } from './rerankNotebookResults.js';

import type { NotebookQdrantHelper } from '../../database/services/NotebookQdrantHelper.js';
import type { PostgresService } from '../../database/services/PostgresService.js';
import type { NotebookAccess } from '../../routes/notebook/notebookAccess.js';
import type { DocumentResult, TopChunk } from '../BaseSearchService/types.js';
import type { DocumentSearchService } from '../document-services/DocumentSearchService/DocumentSearchService.js';
import type {
  DocumentChunkItem,
  DocumentChunksResult,
} from '../document-services/DocumentSearchService/types.js';
import type { PageRange } from '../document-services/TextChunker/types.js';
import type { DocDateKind } from '../documentMeta/headerMeta.js';
import type { SourceDatePrecision } from '../search/recency.js';
import type { ExpandedChunkResult } from '../search/types.js';

/**
 * Die Scheiben-Zahlen für `notebook_quellen` UND `dokumente_lesen` —
 * `agenticLoop/attachedDocuments.ts` re-exportiert sie, die Begründung steht dort.
 */
export const SLICE_DEFAULT_CHARS = 10_000;
export const SLICE_REGISTER_CHARS = 12_000;
export const SLICE_MAX_CHARS = SLICE_REGISTER_CHARS - 400;

const LIST_DEFAULT_LIMIT = 20;
const LIST_MAX_LIMIT = 50;
export const FIND_MAX_LIMIT = 20;
/** Durchschnittliche Wortlänge inkl. Leerzeichen im Deutschen — nur Schätzung. */
const CHARS_PER_WORD = 6.5;

/** Wie in `notebookContractRouter.researchSearch`. */
const MODE_WEIGHTS: Record<FindMode, readonly [number, number]> = {
  hybrid: [0.7, 0.3],
  vector: [1.0, 0.0],
  text: [0.0, 1.0],
};

const NOT_FOUND = 'Notebook nicht gefunden oder kein Zugriff.';
const SOURCE_NOT_FOUND = 'Quelle nicht in diesem Notebook oder kein Zugriff.';

export interface NotebookSourcesDeps {
  db: Pick<PostgresService, 'query'>;
  helper: Pick<
    NotebookQdrantHelper,
    'getCollectionDocuments' | 'isDocumentInCollection' | 'getNotebookCollection'
  >;
  documentService: Pick<DocumentSearchService, 'getDocumentChunks' | 'search'>;
  access: (notebookId: string, userId: string) => Promise<NotebookAccess>;
  rerank: typeof rerankNotebookResults;
}

// ---------------------------------------------------------------------------
// Metadaten
// ---------------------------------------------------------------------------

/** Eine Zeile aus `documents`, wie `fetchDocumentMetadata` sie liest. */
export interface DocumentMetadataRow {
  id: string;
  user_id: string | null;
  title: string;
  filename: string | null;
  page_count: number | null;
  /** bigint — pg liefert es als string. */
  file_size: string | number | null;
  status: string | null;
  source_type: string | null;
  source_url: string | null;
  document_type: string | null;
  created_at: Date | string | null;
  vector_count: number | null;
  wolke_share_link_id: string | null;
  metadata: unknown;
  /** Länge des Originaltexts (`markdown_content`), `null` ohne Original. */
  chars: number | null;
}

/**
 * Die eine Metadaten-Abfrage für Notebook-Quellen — geteilt mit
 * `enrichNotebookCollection`, damit Liste im Chat und Notebook-Seite dieselben
 * Zeilen sehen.
 */
export async function fetchDocumentMetadata(
  db: Pick<PostgresService, 'query'>,
  ids: readonly string[],
  opts: { withChars?: boolean } = {}
): Promise<DocumentMetadataRow[]> {
  if (ids.length === 0) return [];
  // `length(markdown_content)` muss bis zu 500k Zeichen je Zeile entpacken —
  // nur die Quellenliste braucht die Zahl, die Notebook-Seite nicht.
  const chars = opts.withChars ? 'length(markdown_content)' : 'NULL::int';
  return db.query<DocumentMetadataRow>(
    `SELECT id, user_id, title, filename, page_count, file_size, status, source_type, source_url,
            document_type, created_at, vector_count, wolke_share_link_id, metadata,
            ${chars} AS chars
       FROM documents WHERE id = ANY($1) AND deleted_at IS NULL`,
    [ids]
  );
}

/**
 * Die eigene Adresse einer Quelle — nur wo sie eine hat: URL-Import oder
 * Wolke-Datei. Hochgeladene Dateien haben keine. Ein `wolke://`-Schlüssel, der
 * sich nicht (mehr) auflösen lässt, ist kein Link und fällt weg (#3728).
 */
export function documentLink(sourceUrl: string | null | undefined): string | null {
  if (!sourceUrl) return null;
  const url = resolveWolkeDisplayUrl(sourceUrl);
  return /^https?:\/\//i.test(url) ? url : null;
}

/** `documentLink` je Quelle, in einer Abfrage. Quellen ohne Adresse fehlen in der Map. */
export async function fetchDocumentLinks(
  db: Pick<PostgresService, 'query'>,
  ids: readonly string[]
): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = await db.query<{ id: string; source_url: string | null }>(
    `SELECT id, source_url FROM documents
     WHERE id = ANY($1) AND source_url IS NOT NULL AND deleted_at IS NULL`,
    [unique]
  );
  const links = new Map<string, string>();
  for (const row of rows) {
    const url = documentLink(row.source_url);
    if (url) links.set(String(row.id), url);
  }
  return links;
}

export type SourceSortBy =
  'name' | 'date' | 'pages' | 'size' | 'words' | 'chars' | 'status' | 'type';
export type SortOrder = 'asc' | 'desc';

export interface SourceFilter {
  sourceType?: string | undefined;
  status?: string | undefined;
  titleContains?: string | undefined;
  tag?: string | undefined;
  gremium?: string | undefined;
}

export interface NotebookSourceRow {
  id: string;
  title: string;
  sourceType: string | null;
  documentType: string | null;
  sourceUrl: string | null;
  pages: number | null;
  sizeBytes: number | null;
  words: number | null;
  wordsEstimated: boolean;
  chars: number | null;
  status: string | null;
  createdAt: string | null;
  /** Datum aus dem Dokumentkopf (`metadata.doc_meta`) — nicht die Upload-Zeit. */
  docDate: string | null;
  docDateKind: DocDateKind | null;
  gremium: string | null;
  tags: string[];
}

function parseMetadata(raw: unknown): Record<string, unknown> {
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
}

function docMetaOf(meta: Record<string, unknown>): {
  docDate: string | null;
  docDateKind: DocDateKind | null;
  gremium: string | null;
} {
  const dm =
    meta.doc_meta && typeof meta.doc_meta === 'object'
      ? (meta.doc_meta as Record<string, unknown>)
      : {};
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const docDate = str(dm.date);
  return {
    docDate,
    docDateKind: docDate ? (str(dm.dateKind) as DocDateKind | null) : null,
    gremium: str(dm.gremium),
  };
}

/** Das Datum, nach dem eine Quelle sortiert wird: Dokumentdatum, sonst Upload. */
export function sortDateOf(r: NotebookSourceRow): string | null {
  return r.docDate ?? r.createdAt;
}

function toSourceRow(row: DocumentMetadataRow): NotebookSourceRow {
  const meta = parseMetadata(row.metadata);
  const chars = typeof row.chars === 'number' ? row.chars : null;
  const wordCount = typeof meta.wordCount === 'number' ? meta.wordCount : null;
  const words = wordCount ?? (chars !== null ? Math.round(chars / CHARS_PER_WORD) : null);
  const size = row.file_size === null ? NaN : Number(row.file_size);
  const created =
    row.created_at instanceof Date
      ? row.created_at.toISOString()
      : typeof row.created_at === 'string'
        ? row.created_at
        : null;
  return {
    id: String(row.id),
    title: row.title || row.filename || '(ohne Titel)',
    sourceType: row.source_type ?? null,
    documentType: row.document_type ?? null,
    sourceUrl: row.source_url ?? null,
    pages: typeof row.page_count === 'number' && row.page_count > 0 ? row.page_count : null,
    sizeBytes: Number.isFinite(size) && size > 0 ? size : null,
    words,
    wordsEstimated: wordCount === null && words !== null,
    chars,
    status: row.status ?? null,
    createdAt: created,
    ...docMetaOf(meta),
    tags: Array.isArray(meta.tags)
      ? meta.tags.filter((t): t is string => typeof t === 'string')
      : [],
  };
}

const SORT_KEY: Record<SourceSortBy, (r: NotebookSourceRow) => string | number | null> = {
  name: (r) => r.title.toLocaleLowerCase('de'),
  date: (r) => {
    const d = sortDateOf(r);
    return d ? Date.parse(d) : null;
  },
  pages: (r) => r.pages,
  size: (r) => r.sizeBytes,
  words: (r) => r.words,
  chars: (r) => r.chars,
  status: (r) => r.status,
  type: (r) => r.sourceType,
};

export const DESC_BY_DEFAULT: ReadonlySet<SourceSortBy> = new Set([
  'date',
  'pages',
  'size',
  'words',
  'chars',
]);

export function compareRows(sortBy: SourceSortBy, order: SortOrder) {
  const key = SORT_KEY[sortBy];
  const sign = order === 'asc' ? 1 : -1;
  const byTitle = (a: NotebookSourceRow, b: NotebookSourceRow) =>
    a.title.localeCompare(b.title, 'de', { sensitivity: 'base' });
  return (a: NotebookSourceRow, b: NotebookSourceRow): number => {
    const ka = key(a);
    const kb = key(b);
    // Unbekanntes steht immer hinten — in beiden Richtungen.
    if (ka === null && kb === null) return byTitle(a, b);
    if (ka === null) return 1;
    if (kb === null) return -1;
    const cmp =
      typeof ka === 'number' && typeof kb === 'number'
        ? ka - kb
        : String(ka).localeCompare(String(kb), 'de', { sensitivity: 'base' });
    return cmp === 0 ? byTitle(a, b) : sign * cmp;
  };
}

function matchesFilter(row: NotebookSourceRow, filter: SourceFilter | undefined): boolean {
  if (!filter) return true;
  if (filter.sourceType && row.sourceType !== filter.sourceType) return false;
  if (filter.status && row.status !== filter.status) return false;
  if (
    filter.titleContains &&
    !row.title.toLocaleLowerCase('de').includes(filter.titleContains.toLocaleLowerCase('de'))
  ) {
    return false;
  }
  if (filter.tag && !row.tags.includes(filter.tag)) return false;
  if (
    filter.gremium &&
    row.gremium?.toLocaleLowerCase('de') !== filter.gremium.toLocaleLowerCase('de')
  ) {
    return false;
  }
  return true;
}

/** Die Zeilen zu `ids`, gefiltert, ohne Sortierung. Gelöschte Dokumente fehlen. */
export async function sourceRowsFor(
  db: Pick<PostgresService, 'query'>,
  ids: readonly string[],
  filter?: SourceFilter,
  opts: { withChars?: boolean } = {}
): Promise<NotebookSourceRow[]> {
  const rows = await fetchDocumentMetadata(db, ids, opts);
  return rows.map(toSourceRow).filter((r) => matchesFilter(r, filter));
}

/** Alle Quellen eines Notebooks, gefiltert und sortiert — ohne Seitengrenze. */
export async function allNotebookSources(
  input: {
    collectionId: string;
    sortBy?: SourceSortBy | undefined;
    order?: SortOrder | undefined;
    filter?: SourceFilter | undefined;
  },
  deps: Pick<NotebookSourcesDeps, 'db' | 'helper'>
): Promise<NotebookSourceRow[]> {
  const links = await deps.helper.getCollectionDocuments(input.collectionId);
  const rows = await sourceRowsFor(
    deps.db,
    links.map((l) => l.document_id),
    input.filter,
    { withChars: true }
  );
  const sortBy = input.sortBy ?? 'date';
  const order = input.order ?? (DESC_BY_DEFAULT.has(sortBy) ? 'desc' : 'asc');
  return rows.sort(compareRows(sortBy, order));
}

export async function listNotebookSources(
  input: {
    collectionId: string;
    sortBy?: SourceSortBy | undefined;
    order?: SortOrder | undefined;
    filter?: SourceFilter | undefined;
    offset?: number | undefined;
    limit?: number | undefined;
  },
  deps: Pick<NotebookSourcesDeps, 'db' | 'helper'>
): Promise<{ total: number; items: NotebookSourceRow[] }> {
  const filtered = await allNotebookSources(input, deps);
  const offset = Math.max(0, Math.floor(input.offset ?? 0));
  const limit = Math.min(
    LIST_MAX_LIMIT,
    Math.max(1, Math.floor(input.limit ?? LIST_DEFAULT_LIMIT))
  );
  return { total: filtered.length, items: filtered.slice(offset, offset + limit) };
}

/**
 * Die Quelle zu einer sourceId, die kein ref dieses Notebooks ist — meist ein
 * geratener Name („Niederschrift", der Dateiname). Genau eine Quelle im
 * Notebook, oder genau ein Titel, der den Namen enthält (oder in ihm steht);
 * sonst `null`.
 */
export function matchSourceByName(
  rows: readonly NotebookSourceRow[],
  wanted: string
): NotebookSourceRow | null {
  if (rows.length === 1) return rows[0] ?? null;
  const norm = (s: string) =>
    s
      .toLocaleLowerCase('de')
      .replace(/\.[a-z0-9]{2,4}$/, '')
      .replace(/[_\-.\s]+/g, ' ')
      .trim();
  const w = norm(wanted);
  if (w.length < 3) return null;
  const hits = rows.filter((r) => {
    const t = norm(r.title);
    return t.length >= 3 && (t.includes(w) || w.includes(t));
  });
  return hits.length === 1 ? (hits[0] ?? null) : null;
}

// ---------------------------------------------------------------------------
// Zugriff
// ---------------------------------------------------------------------------

export type ResolvedSource =
  | { ok: true; ownerUserId: string; collectionName: string; title: string }
  | { ok: false; error: string };

/** DIE Zugriffsregel — jeder Lesezugriff auf eine Quelle geht hier durch. */
export async function resolveSourceInNotebook(
  input: { collectionId: string; sourceId: string; userId: string },
  deps: Pick<NotebookSourcesDeps, 'db' | 'helper' | 'access'>
): Promise<ResolvedSource> {
  const access = await deps.access(input.collectionId, input.userId);
  if (!access.exists || !access.canRead) return { ok: false, error: NOT_FOUND };
  if (!(await deps.helper.isDocumentInCollection(input.collectionId, input.sourceId))) {
    return { ok: false, error: SOURCE_NOT_FOUND };
  }
  const [collection, rows] = await Promise.all([
    deps.helper.getNotebookCollection(input.collectionId),
    deps.db.query<{ user_id: string | null; title: string | null }>(
      'SELECT user_id, title FROM documents WHERE id = $1 AND deleted_at IS NULL',
      [input.sourceId]
    ),
  ]);
  if (!collection) return { ok: false, error: NOT_FOUND };
  const owner = rows[0]?.user_id;
  if (!owner) return { ok: false, error: SOURCE_NOT_FOUND };
  return {
    ok: true,
    ownerUserId: String(owner),
    collectionName: collection.name,
    title: rows[0]?.title || '(ohne Titel)',
  };
}

export interface ReaderSource {
  ownerUserId: string;
  title: string;
  sourceUrl: string | null;
  /** The kept upload (`documentOriginals.ts`); `null` for everything ingested before it or not uploaded. */
  original: { path: string; filename: string | null; mimetype: string | null } | null;
}

/**
 * Der Zugriff des Dokument-Readers auf eine eigene Quelle: die Eigentümer*in
 * liest immer, Mitglieder eines Projekts, in das die Datei geteilt ist, ebenso;
 * alle anderen nur über `resolveSourceInNotebook` — dieselbe Regel wie
 * `notebook_quellen`. `null` ohne Zugriff, egal warum: ein fremdes Dokument
 * sieht aus wie ein fehlendes.
 */
export async function resolveReaderSource(
  input: { documentId: string; notebookId: string | null; userId: string },
  deps: Pick<NotebookSourcesDeps, 'db' | 'helper' | 'access'>
): Promise<ReaderSource | null> {
  const [row] = await deps.db.query<{
    user_id: string | null;
    title: string | null;
    source_url: string | null;
    file_path: string | null;
    filename: string | null;
    metadata: Record<string, unknown> | null;
    project_shared: boolean | null;
  }>(
    `SELECT user_id, title, source_url, file_path, filename, metadata,
            id::text IN ${projectSharedContentIdsSql('documents', '$2')} AS project_shared
       FROM documents WHERE id = $1 AND deleted_at IS NULL`,
    [input.documentId, input.userId]
  );
  if (!row?.user_id) return null;
  // Shared into a Projekt the reader actively belongs to: the same rule as the
  // chat's document scope (`documentScopeAccess.ts`).
  if (row.user_id !== input.userId && !row.project_shared) {
    if (!input.notebookId) return null;
    const shared = await resolveSourceInNotebook(
      { collectionId: input.notebookId, sourceId: input.documentId, userId: input.userId },
      deps
    );
    if (!shared.ok) return null;
  }
  return {
    ownerUserId: row.user_id,
    title: row.title || '(ohne Titel)',
    sourceUrl: documentLink(row.source_url),
    original: row.file_path
      ? {
          path: row.file_path,
          filename: row.filename ?? null,
          mimetype: typeof row.metadata?.mimetype === 'string' ? row.metadata.mimetype : null,
        }
      : null,
  };
}

// ---------------------------------------------------------------------------
// Text, Gliederung, Scheiben
// ---------------------------------------------------------------------------

export interface ChunkLocator {
  index: number;
  charStart: number;
  charEnd: number;
  pageNumber: number | null;
}

export interface SourceText {
  text: string;
  origin: 'original' | 'chunks';
  chunkMap: ChunkLocator[];
  /** Die Chunks samt Gliederungsfeldern — `outlineSource` und `section` brauchen sie. */
  chunks: DocumentChunkItem[];
}

/**
 * Offsets je Chunk im Originaltext. Aus der Nutzlast, wo sie steht; sonst der
 * Chunktext der Reihe nach im Original gesucht. Nicht gefunden (Chunk trägt
 * z. B. einen Überschriften-Präfix) → er beginnt, wo der vorige endete.
 */
export function locateInOriginal(text: string, chunks: DocumentChunkItem[]): ChunkLocator[] {
  let cursor = 0;
  return chunks.map((c) => {
    let start: number;
    let end: number;
    if (typeof c.charStart === 'number' && typeof c.charEnd === 'number') {
      start = c.charStart;
      end = c.charEnd;
    } else {
      const found = text.indexOf(c.text, cursor);
      start = found === -1 ? cursor : found;
      end = start + c.text.length;
    }
    cursor = end;
    return { index: c.index, charStart: start, charEnd: end, pageNumber: c.pageNumber ?? null };
  });
}

/** Kürzeste Überlappung, die als Wiederholung gilt; ein kürzerer gleicher Anfang ist Zufall. */
const MIN_CHUNK_OVERLAP = 20;

/**
 * Wie viele Zeichen am Anfang von `next` schon am Ende von `joined` stehen.
 * Der Chunker wiederholt die letzten Sätze eines Chunks am Anfang des nächsten
 * (`sentenceRepack`) — byte-gleich, weil beide aus demselben Text geschnitten
 * sind. Die frühste Fundstelle ist die längste Überlappung. Gesucht wird nur
 * in den letzten `SENTENCE_OVERLAP_CHARS` Zeichen: ein Absatz, der im Text
 * wirklich zweimal hintereinander steht, ist länger und bleibt doppelt.
 */
function chunkOverlap(joined: string, next: string): number {
  const probe = next.slice(0, MIN_CHUNK_OVERLAP);
  if (probe.length < MIN_CHUNK_OVERLAP) return 0;
  let pos = joined.indexOf(
    probe,
    Math.max(0, joined.length - Math.min(next.length, SENTENCE_OVERLAP_CHARS))
  );
  while (pos !== -1) {
    if (next.startsWith(joined.slice(pos))) return joined.length - pos;
    pos = joined.indexOf(probe, pos + 1);
  }
  return 0;
}

/**
 * Der Text einer Quelle ohne gespeichertes Original: die Chunks in Reihenfolge,
 * ihre Überlappung nur einmal. Bloß aneinandergehängt stand jede Überlappung
 * doppelt im Text — eine Wortzählung lag dann um ein Viertel zu hoch (#6144).
 * Die Offsets zeigen in diesen Text; die Nutzlast-Offsets zeigen ins Original
 * und gelten hier NICHT. Ohne erkannte Überlappung trennt eine Leerzeile.
 */
export function joinChunks(chunks: readonly DocumentChunkItem[]): {
  text: string;
  chunkMap: ChunkLocator[];
} {
  let text = '';
  const chunkMap = chunks.map((c, i) => {
    const overlap = i === 0 ? 0 : chunkOverlap(text, c.text);
    let start: number;
    if (i === 0) {
      start = 0;
      text = c.text;
    } else if (overlap > 0) {
      start = text.length - overlap;
      text += c.text.slice(overlap);
    } else {
      start = text.length + 2;
      text = `${text}\n\n${c.text}`;
    }
    return {
      index: c.index,
      charStart: start,
      charEnd: start + c.text.length,
      pageNumber: c.pageNumber ?? null,
    };
  });
  return { text, chunkMap };
}

/**
 * Der Lesetext einer Quelle: das gespeicherte Original, wo es eins gibt, sonst
 * die Verkettung der Chunks — samt Offsets jedes Chunks im gewählten Text.
 * Eine Regel für die Lese-Werkzeuge und die Zitat-Seitenleiste.
 */
export function composeSourceText(
  original: string | null,
  chunks: DocumentChunkItem[]
): { text: string; fromOriginal: boolean; chunkMap: ChunkLocator[] } {
  if (original?.trim()) {
    return { text: original, fromOriginal: true, chunkMap: locateInOriginal(original, chunks) };
  }
  return { ...joinChunks(chunks), fromOriginal: false };
}

/** Der Fehlertext von `getDocumentChunks` für eine Quelle ohne Chunks. */
const NO_CHUNKS_FOUND = 'No chunks found';

/**
 * Die Chunks eines Lesevorgangs. „No chunks found" ist ein legitimer Befund
 * (Quelle ohne Chunks); jeder andere Fehlschlag wird geworfen — sonst läse ein
 * Qdrant-Ausfall sich als „keine Seitenzahlen" oder „keine Gliederung".
 */
export function chunksOrThrow(result: DocumentChunksResult): DocumentChunkItem[] {
  if (result.success) return result.chunks;
  if (result.error === NO_CHUNKS_FOUND) return [];
  throw new Error(`getDocumentChunks failed: ${result.error ?? 'unknown error'}`);
}

export async function readSourceText(
  input: { sourceId: string; ownerUserId: string },
  deps: Pick<NotebookSourcesDeps, 'db' | 'documentService'>
): Promise<SourceText> {
  const [rows, chunkResult] = await Promise.all([
    deps.db.query<{ markdown_content: string | null }>(
      'SELECT markdown_content FROM documents WHERE id = $1 AND deleted_at IS NULL',
      [input.sourceId]
    ),
    deps.documentService.getDocumentChunks(input.ownerUserId, input.sourceId),
  ]);
  const chunks = chunksOrThrow(chunkResult);
  const composed = composeSourceText(rows[0]?.markdown_content ?? null, chunks);
  return {
    text: composed.text,
    origin: composed.fromOriginal ? 'original' : 'chunks',
    chunkMap: composed.chunkMap,
    chunks,
  };
}

export interface SourceSlice {
  slice: string;
  from: number;
  to: number;
  total: number;
  continuationHint: string | null;
  pageRange: { from: number; to: number } | null;
}

/**
 * Seitenbereiche aus den `## Seite N`-Marken des gespeicherten Texts. Genauer
 * als die Chunks: eine kurze Seite hat oft keinen Chunk, der auf ihr beginnt,
 * steht aber als eigene Marke im Text. Leer, wenn der Text keine Marken hat.
 */
export function markedPageRanges(text: string): PageRange[] {
  return buildPageRangesFromRaw(text);
}

/**
 * Die Seite eines Offsets nach den `## Seite N`-Marken — `null` ohne Marken
 * oder vor der ersten. Ein Chunk trägt die Seite, auf der er BEGINNT; ein
 * Treffer hinter einem Seitenwechsel im selben Chunk stünde sonst eine Seite zu früh.
 */
export function markedPageAt(marked: readonly PageRange[], offset: number): number | null {
  return marked.find((r) => r.start <= offset && offset < r.end)?.page ?? null;
}

/**
 * Die letzte Seite, die eine Passage erreicht: die höchste `## Seite N`-Marke
 * INNERHALB ihres Zeichenbereichs, auf die dort noch Text folgt. Die Startseite kennt
 * der Chunk schon genau. Gelesen werden nur die Seitenzahlen, nicht der Text.
 * Schlüssel ist der Index in `spans`; ohne Marke im Bereich kein Eintrag.
 *
 * Die Offsets sind JS-Offsets (UTF-16), `substr` zählt Codepoints. Deshalb wird
 * jedes Zeichen außerhalb der BMP vorher zu zwei Zeichen — sonst säße das Fenster
 * hinter jedem Emoji eine Stelle zu weit rechts (#3656). Gekürzt auf das längste
 * Fenster je Dokument: `left` in Codepoints reicht immer mindestens so weit.
 * `MATERIALIZED`, weil der Planer die Ersetzung sonst in die Unterabfrage je
 * Passage schiebt — dann liefe sie pro Passage über bis zu 10 MB statt einmal.
 */
export async function loadPassagePageEnds(
  db: Pick<PostgresService, 'query'>,
  spans: ReadonlyArray<{ sourceId: string; charStart: number; charEnd: number }>
): Promise<Map<number, number>> {
  if (spans.length === 0) return new Map();
  const rows = await db.query<{ i: string | number; page: number | null }>(
    `WITH x AS (
       SELECT * FROM unnest($1::uuid[], $2::int[], $3::int[]) WITH ORDINALITY AS x(id, s, e, i)
     ), u AS MATERIALIZED (
       SELECT d.id,
              regexp_replace(left(d.markdown_content, w.e),
                             '[\\U00010000-\\U0010FFFF]', '..', 'g') AS md
         FROM (SELECT id, max(e) AS e FROM x GROUP BY id) w
         JOIN documents d ON d.id = w.id AND d.deleted_at IS NULL
     )
     SELECT x.i,
            (SELECT max(m[1]::int)
               FROM regexp_matches(substr(u.md, x.s + 1, x.e - x.s),
                                   '##\\s*Seite\\s+(\\d+)\\s*\\S', 'gi') AS m) AS page
       FROM x JOIN u ON u.id = x.id`,
    [spans.map((p) => p.sourceId), spans.map((p) => p.charStart), spans.map((p) => p.charEnd)]
  );
  const out = new Map<number, number>();
  for (const r of rows) {
    if (r.page !== null) out.set(Number(r.i) - 1, Number(r.page));
  }
  return out;
}

export function sliceSource(
  text: string,
  opts: { von: number; zeichen?: number | undefined },
  chunkMap: readonly ChunkLocator[]
): SourceSlice {
  const total = text.length;
  const from = Math.min(total, Math.max(0, Math.floor(opts.von)));
  const chars = Math.min(
    SLICE_MAX_CHARS,
    Math.max(1, Math.floor(opts.zeichen ?? SLICE_DEFAULT_CHARS))
  );
  const slice = text.slice(from, from + chars);
  const to = from + slice.length;
  const marked = markedPageRanges(text);
  const pages =
    marked.length > 0
      ? marked.filter((r) => r.start < to && r.end > from).map((r) => r.page)
      : chunkMap
          .filter((c) => c.pageNumber !== null && c.charStart < to && c.charEnd > from)
          .map((c) => c.pageNumber as number);
  return {
    slice,
    from,
    to,
    total,
    continuationHint:
      to < total ? `[Zeichen ${from}–${to} von ${total} — weiter mit von=${to}]` : null,
    pageRange: pages.length ? { from: Math.min(...pages), to: Math.max(...pages) } : null,
  };
}

/** Der Zeichenbereich, den eine Menge Chunks im Text belegt — `null` ohne Treffer. */
export function charRangeOfChunks(
  chunkMap: readonly ChunkLocator[],
  pick: (c: ChunkLocator) => boolean
): { von: number; zeichen: number } | null {
  const hit = chunkMap.filter(pick);
  if (hit.length === 0) return null;
  const von = Math.min(...hit.map((c) => c.charStart));
  const bis = Math.max(...hit.map((c) => c.charEnd));
  return { von, zeichen: Math.max(1, bis - von) };
}

export interface OutlineEntry {
  sectionIndex: number | null;
  headingPath: string[];
  heading: string | null;
  chunkFrom: number;
  chunkTo: number;
  pageFrom: number | null;
  pageTo: number | null;
  chars: number;
}

export function outlineSource(chunks: readonly DocumentChunkItem[]): OutlineEntry[] {
  const out: OutlineEntry[] = [];
  let lastKey: string | null = null;
  for (const c of chunks) {
    const path = c.headingPath ?? [];
    const key =
      typeof c.sectionIndex === 'number' ? `s:${c.sectionIndex}` : `h:${path.join(' > ')}`;
    const page = c.pageNumber ?? null;
    const current = out[out.length - 1];
    if (current && key === lastKey) {
      current.chunkTo = c.index;
      current.chars += c.text.length;
      current.heading ??= c.heading ?? null;
      if (page !== null) {
        current.pageFrom = current.pageFrom === null ? page : Math.min(current.pageFrom, page);
        current.pageTo = current.pageTo === null ? page : Math.max(current.pageTo, page);
      }
      continue;
    }
    out.push({
      sectionIndex: typeof c.sectionIndex === 'number' ? c.sectionIndex : null,
      headingPath: path,
      heading: c.heading ?? null,
      chunkFrom: c.index,
      chunkTo: c.index,
      pageFrom: page,
      pageTo: page,
      chars: c.text.length,
    });
    lastKey = key;
  }
  return out;
}

/** Deckel der Gliederung — dieselbe Zahl wie der Detailblock von `notebooks.get`. */
export const OUTLINE_CHARS = 4000;

/** Die Gliederung als nummerierte Textzeilen — für die Quellenregistrierung. */
export function renderOutline(title: string, outline: readonly OutlineEntry[]): string {
  const lines = outline.map((e, i) => {
    const name = e.heading ?? (e.headingPath.at(-1) || '(ohne Überschrift)');
    const depth = Math.max(0, e.headingPath.length - 1);
    const pages =
      e.pageFrom === null
        ? ''
        : e.pageFrom === e.pageTo
          ? `, S. ${e.pageFrom}`
          : `, S. ${e.pageFrom}–${e.pageTo}`;
    const section = e.sectionIndex === null ? '' : `section=${e.sectionIndex}, `;
    return `${'  '.repeat(depth)}${i + 1}. ${name} (${section}Chunks ${e.chunkFrom}–${e.chunkTo}${pages})`;
  });
  return applyContextCap(
    [`Gliederung von „${title}"`, ...lines].join('\n'),
    OUTLINE_CHARS,
    'notebook_quellen:outline'
  );
}

// ---------------------------------------------------------------------------
// Passagensuche
// ---------------------------------------------------------------------------

export type FindMode = 'hybrid' | 'vector' | 'text';

export interface Passage {
  sourceId: string;
  title: string;
  chunkIndex: number;
  pageNumber: number | null;
  charStart: number | null;
  charEnd: number | null;
  /**
   * Ohne Rerank der Wert des Chunks selbst (`TopChunk.similarity`, samt
   * Begriffs-Bonus), sonst der Cross-Encoder-Wert. Nur wo die Suchschicht
   * keinen Chunk-Wert liefert, der des Dokuments.
   */
  score: number;
  hasTerm: boolean;
  text: string;
  /** `published_at` der Fundstelle, soweit die Sammlung eines führt. */
  date?: string | null | undefined;
  /** Wie genau `date` bekannt ist; bei `year` sind Monat und Tag geraten. */
  datePrecision?: SourceDatePrecision | null | undefined;
  /** Art der Quelle laut Sammlung („Beschluss“, „Pressemitteilung“ …), soweit bekannt. */
  contentType?: string | null | undefined;
  /** Wer die Quelle herausgibt (z. B. Landesverband oder Fraktion), soweit bekannt. */
  publisher?: string | null | undefined;
}

/** Standardlänge eines Passagen-Auszugs. */
export const PASSAGE_EXCERPT_CHARS = 600;

/**
 * Ein Auszug um die Fundstelle statt ab Chunk-Anfang: die ganze Anfrage, sonst
 * der längste Begriff der Anfrage (ab vier Zeichen), der im Text vorkommt. Ohne
 * Fundstelle der Anfang. Geschnitten wird an Wortgrenzen, ohne Hervorhebung —
 * der Auszug soll sich wörtlich zitieren lassen.
 */
export function passageExcerpt(
  text: string,
  query: string,
  maxLen: number = PASSAGE_EXCERPT_CHARS
): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  const lower = clean.toLowerCase();
  const terms = [
    query.trim().toLowerCase(),
    ...query
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((t) => t.length >= 4)
      // Längste zuerst: in „Wie stehen die Grünen zu Klimaanlagen?“ trägt
      // „Klimaanlagen“ die Frage, nicht das überall vorkommende „Grünen“.
      .sort((a, b) => b.length - a.length),
  ].filter(Boolean);
  let idx = -1;
  for (const term of terms) {
    idx = lower.indexOf(term);
    if (idx !== -1) break;
  }
  let start = idx === -1 ? 0 : Math.max(0, idx - Math.floor(maxLen * 0.35));
  let end = Math.min(clean.length, start + maxLen);
  if (end === clean.length) start = Math.max(0, end - maxLen);
  if (start > 0) {
    const space = clean.indexOf(' ', start);
    if (space !== -1 && space < start + 40) start = space + 1;
  }
  if (end < clean.length) {
    const space = clean.lastIndexOf(' ', end);
    if (space > end - 40) end = space;
  }
  return `${start > 0 ? '…' : ''}${clean.slice(start, end).trim()}${end < clean.length ? '…' : ''}`;
}

function toPassage(doc: DocumentResult, tc: TopChunk): Passage {
  return {
    sourceId: doc.document_id,
    title: doc.title || doc.filename || '(ohne Titel)',
    chunkIndex: tc.chunk_index,
    pageNumber: tc.page_number ?? null,
    charStart: tc.char_start ?? null,
    charEnd: tc.char_end ?? null,
    score: tc.similarity ?? doc.similarity_score,
    hasTerm: tc.has_term === true,
    text: tc.text ?? tc.preview,
  };
}

const passageKey = (p: { sourceId: string; chunkIndex: number }): string =>
  `${p.sourceId}:${p.chunkIndex}`;

/** Höchstens so viele Passagen je Quelle, solange andere Quellen Plätze füllen können. */
export const FIND_PER_SOURCE = 3;

/**
 * Die ersten `limit` Passagen, mit höchstens `FIND_PER_SOURCE` je Quelle —
 * ohne Rerank tragen alle Chunks eines Dokuments denselben Wert und belegten
 * sonst geschlossen die Spitze (Live 04.11.2026: 8 von 10 Plätzen aus dem
 * Nachbarbeschluss, die gesuchte Zahl stand in Quelle 5, der Loop meldete
 * „nicht enthalten"). Bleiben Plätze frei, weil es zu wenige Quellen gibt,
 * füllen die zurückgestellten Passagen sie auf — eine Suche in EINER Quelle
 * verliert nichts. Die Reihenfolge der Eingabe bleibt erhalten.
 */
export function spreadAcrossSources<T extends { sourceId: string }>(
  ranked: readonly T[],
  limit: number,
  perSourceMax: number = FIND_PER_SOURCE
): T[] {
  const perSource = new Map<string, number>();
  const picked = new Set<number>();
  ranked.forEach((p, i) => {
    if (picked.size >= limit) return;
    const n = perSource.get(p.sourceId) ?? 0;
    if (n >= perSourceMax) return;
    perSource.set(p.sourceId, n + 1);
    picked.add(i);
  });
  ranked.forEach((_, i) => {
    if (picked.size < limit) picked.add(i);
  });
  return ranked.filter((_, i) => picked.has(i));
}

export async function findPassages(
  input: {
    documentIds: readonly string[];
    query: string;
    mode: FindMode;
    limit: number;
    rerank: boolean;
    userId: string;
  },
  deps: Pick<NotebookSourcesDeps, 'documentService' | 'rerank'>
): Promise<{ passages: Passage[]; reranked: boolean }> {
  if (input.documentIds.length === 0) return { passages: [], reranked: false };
  const limit = Math.min(FIND_MAX_LIMIT, Math.max(1, Math.floor(input.limit)));
  const [vectorWeight, textWeight] = MODE_WEIGHTS[input.mode];
  // Mit `documentIds` filtert die Suche NICHT auf die user_id der Aufrufer*in
  // (searchOperations.vitest.ts) — die Ids sind die Freigabe, geprüft vom Aufrufer.
  const resp = await deps.documentService.search({
    query: input.query,
    userId: input.userId,
    options: {
      limit: limit * 3,
      mode: input.mode === 'text' ? 'text' : 'hybrid',
      vectorWeight,
      textWeight,
      threshold: 0.2,
      searchCollection: 'documents',
    },
    filters: { documentIds: [...input.documentIds] },
  });

  // Ein Fehlschlag (Qdrant, Einbettung) kommt als `success:false` mit leeren
  // Treffern zurück — ungeprüft läse er sich als „steht nicht im Notebook".
  if (!resp.success) {
    throw new Error(`notebook search failed: ${resp.error ?? resp.message ?? 'unknown error'}`);
  }

  // Stabile Sortierung: gleiche Dokumentwerte behalten die Chunk-Reihenfolge der Suche.
  const sorted = (resp.results ?? [])
    .flatMap((doc) => (doc.top_chunks ?? []).map((tc) => toPassage(doc, tc)))
    .filter((p) => p.text.trim().length > 0)
    .sort((a, b) => b.score - a.score);
  // Dieselbe Datei zweimal im Notebook: gleicher Titel, gleicher Text, zwei
  // Quellen — die Kopie belegte sonst Plätze und doppelte jedes Zitat. Die
  // erste gewinnt. Zwei verschiedene Quellen mit demselben wörtlichen Absatz
  // bleiben beide (anderer Titel).
  const seenCopy = new Set<string>();
  const flat = sorted.filter((p) => {
    const key = uploadCopyKey(p.title, p.text);
    if (key === null || seenCopy.has(key)) return false;
    seenCopy.add(key);
    return true;
  });

  // `rerankNotebookResults` überspringt selbst bei ≤ 3 Ergebnissen — hier
  // gar nicht erst aufgerufen, damit `reranked` stimmt.
  if (!input.rerank || flat.length <= 3) {
    return { passages: spreadAcrossSources(flat, limit), reranked: false };
  }

  const candidates: ExpandedChunkResult[] = flat.slice(0, FIND_MAX_LIMIT).map((p) => ({
    document_id: p.sourceId,
    source_url: null,
    title: p.title,
    snippet: p.text.slice(0, 300),
    chunk_text: p.text,
    filename: null,
    similarity: p.score,
    chunk_index: p.chunkIndex,
    page_number: p.pageNumber,
  }));
  const byKey = new Map(flat.map((p) => [passageKey(p), p]));
  const ranked = await deps.rerank({
    results: candidates,
    referencesMap: {},
    question: input.query,
    limit,
    inputLimit: candidates.length,
    mode: 'sort',
  });
  const passages = ranked.results.flatMap((r) => {
    const p = byKey.get(passageKey({ sourceId: r.document_id, chunkIndex: r.chunk_index }));
    return p ? [{ ...p, score: r.similarity }] : [];
  });
  return { passages: spreadAcrossSources(passages, limit), reranked: true };
}
