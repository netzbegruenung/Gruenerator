/**
 * Die eine Passagensuche des MCP-Servers: `gruenerator_search`,
 * `notebook_quellen find` und `notebooks search` liefern dieselbe Form.
 *
 * Ein Aufruf darf mehrere Ziele haben — System-Sammlungen (Schlüssel wie
 * `deutschland`) und eigene Notebooks (UUID). Je Ziel läuft die Suche, die es
 * schon gibt (`findSystemPassages`, `findPassages`, für Remote-Sammlungen die
 * Dokumentsuche mit `systemSearchTarget`); hier wird nur gemischt, je Quelle
 * gestreut und in eine Form gebracht. Ein Ziel, das ausfällt, steht in
 * `unavailable` — nie als „keine Treffer".
 *
 * Warum Passagen statt Dokumente: ein externer Client schreibt die Antwort
 * selbst und braucht dafür die Stelle (Seite, Zeichenbereich) und eine
 * `sourceId`, mit der `notebook_quellen read`/`cite` weiterliest.
 */
import { buildSourceRef } from '@gruenerator/shared/utils';

import { resolveNotebookCollections } from '../../config/notebookCollectionMap.js';
import {
  applyDefaultFilter,
  buildSubcategoryFilter,
  getCanonicalByKey,
  getSearchParams,
  getSystemCollectionConfig,
  isRemoteCollection,
  systemSearchTarget,
  type SubcategoryFilters,
  type SystemCollectionConfig,
} from '../../config/systemCollectionsConfig.js';
import { NotebookQdrantHelper } from '../../database/services/NotebookQdrantHelper.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { getQdrantDocumentService } from '../../services/document-services/DocumentSearchService/index.js';
import { checkNotebookAccess } from '../../services/notebook/notebookAccess.js';
import {
  filterNotebookDocs,
  loadNotebookDocs,
  notebookDocDay,
} from '../../services/notebook/notebookFacets.js';
import {
  fetchDocumentLinks,
  findPassages,
  passageExcerpt,
  spreadAcrossSources,
  type FindMode,
  type NotebookSourcesDeps,
  type Passage,
} from '../../services/notebook/notebookSources.js';
import { isSourceUnavailable } from '../../services/notebook/remoteSources/errors.js';
import { rerankNotebookResults } from '../../services/notebook/rerankNotebookResults.js';
import {
  findSystemPassages,
  resolveSystemCollection,
  type SystemNotebookSourcesDeps,
} from '../../services/notebook/systemNotebookSources.js';
import { priorityBoost } from '../../services/search/priority.js';
import { isoDateAtPrecision } from '../../services/search/recency.js';
import { collapseAliasDuplicates } from '../chat/agents/directSearchExecutors.js';
import { formatRelevance } from '../chat/agents/searchFormatting.js';

import type { QdrantFilter } from '../../database/services/QdrantService/types.js';

export const PASSAGE_LIMIT_MAX = 20;
export const PASSAGE_TARGETS_MAX = 5;
const FULL_TEXT_MAX = 2400;

export type PassageDetail = 'concise' | 'full';
export type PassageSort = 'relevance' | 'date_desc' | 'date_asc';

export interface PassageHit {
  ref: string | null;
  rank: number;
  title: string;
  url: string | null;
  /** Sammlungsschlüssel oder Notebook-ID — `notebookId` für `notebook_quellen`. */
  collection: string;
  notebookId: string;
  /** Für `notebook_quellen read`/`cite`: bei System-Sammlungen die URL, sonst die Dokument-ID. */
  sourceId: string;
  page: number | null;
  charStart: number | null;
  charEnd: number | null;
  /** Datum der Quelle, so genau wie bekannt (`JJJJ-MM-TT`, `JJJJ-MM` oder `JJJJ`). */
  date: string | null;
  /** Art der Quelle („Beschluss“, „Pressemitteilung“ …), soweit die Sammlung sie führt. */
  contentType: string | null;
  /** Herausgeber, z. B. Landesverband oder Fraktion, soweit die Sammlung ihn führt. */
  publisher: string | null;
  score: number;
  relevance: string;
  matched: boolean;
  excerpt: string;
  text?: string;
}

export interface PassageSearchResult {
  query: string;
  targets: string[];
  resultsCount: number;
  results: PassageHit[];
  /** Ziele, die nicht durchsucht werden konnten — mit Grund. */
  unavailable: Array<{ target: string; reason: string }>;
}

export interface PassageSearchInput {
  query: string;
  targets: readonly string[];
  userId: string | null;
  /** System-Sammlungen, die dieser Aufrufer lesen darf. */
  allowedCollections: readonly string[];
  mode?: FindMode;
  filters?: SubcategoryFilters;
  limit?: number;
  perSource?: number;
  detail?: PassageDetail;
  rerank?: boolean;
  /**
   * `date_*` ordnet die relevantesten Treffer nach Datum — es holt nicht die
   * neuesten Quellen. Für „nur aus 2025" `filters.date_from`/`date_to`.
   */
  sortBy?: PassageSort;
}

export interface PassageSearchDeps {
  documentService: SystemNotebookSourcesDeps['documentService'];
  helper: Pick<NotebookQdrantHelper, 'getCollectionDocuments' | 'getNotebookCollection'>;
  access: NotebookSourcesDeps['access'];
  db: NotebookSourcesDeps['db'];
  rerank: NotebookSourcesDeps['rerank'];
}

let helperSingleton: NotebookQdrantHelper | null = null;

export function getNotebookHelper(): NotebookQdrantHelper {
  return (helperSingleton ??= new NotebookQdrantHelper());
}

function defaultDeps(): PassageSearchDeps {
  return {
    documentService: getQdrantDocumentService(),
    helper: getNotebookHelper(),
    access: async (id, userId) => await checkNotebookAccess(id, userId),
    db: getPostgresInstance(),
    rerank: rerankNotebookResults,
  };
}

interface TargetPassage extends Passage {
  target: string;
  url: string | null;
}

const NOT_FOUND = 'Notebook nicht gefunden oder kein Zugriff.';

/** Die Filter der Sammlung samt Standardfilter (z. B. Landesverband), wie in `executeDirectSearch`. */
function collectionFilter(
  config: SystemCollectionConfig,
  filters: SubcategoryFilters | undefined
): QdrantFilter | undefined {
  return applyDefaultFilter(config.id, buildSubcategoryFilter(filters));
}

async function searchCollection(
  config: SystemCollectionConfig,
  input: Required<Pick<PassageSearchInput, 'query' | 'mode'>> & {
    filters: SubcategoryFilters | undefined;
    limit: number;
    rerank: boolean;
  },
  deps: PassageSearchDeps
): Promise<TargetPassage[]> {
  const params = getSearchParams(config.id);
  const additionalFilter = collectionFilter(config, input.filters);
  // Ohne Feldfilter ist es der Weg von `notebook_quellen find` (mit Rerank und
  // Streuung); mit Filtern oder bei einer Remote-Sammlung fragt die
  // Dokumentsuche direkt — `findSystemPassages` kennt nur URL-Filter.
  if (!isRemoteCollection(config) && !input.filters) {
    const system = resolveSystemCollection(config.key, [config.key]);
    if (system && !('error' in system)) {
      const { passages } = await findSystemPassages(
        {
          collection: system.collection,
          query: input.query,
          mode: input.mode,
          limit: input.limit,
          rerank: input.rerank,
        },
        deps
      );
      return passages.map((p) => ({ ...p, target: config.key, url: p.sourceId }));
    }
  }
  const resp = await deps.documentService.search({
    query: input.query,
    userId: undefined,
    options: {
      limit: input.limit * 3,
      mode: input.mode,
      vectorWeight: params.vectorWeight,
      textWeight: params.textWeight,
      threshold: params.threshold,
      recallLimit: params.recallLimit,
      qualityMin: params.qualityMin,
      ...systemSearchTarget(config),
      ...(additionalFilter ? { additionalFilter } : {}),
    },
  });
  if (!resp.success) {
    throw new Error(
      isSourceUnavailable(resp) && resp.error
        ? resp.error
        : 'Die Suche ist gerade gestört — es konnte nicht gesucht werden.'
    );
  }
  return collapseAliasDuplicates(resp.results ?? []).flatMap((doc) =>
    (doc.top_chunks ?? []).map((tc) => {
      const sourceId = doc.source_url ?? doc.document_id;
      return {
        target: config.key,
        url: doc.source_url ?? null,
        sourceId,
        title: doc.title || '(ohne Titel)',
        chunkIndex: tc.chunk_index,
        pageNumber: tc.page_number ?? null,
        charStart: tc.char_start ?? null,
        charEnd: tc.char_end ?? null,
        score: tc.similarity ?? doc.similarity_score,
        hasTerm: tc.has_term === true,
        text: tc.text ?? tc.preview,
        date: doc.published_at ?? null,
        datePrecision: doc.date_precision ?? null,
        contentType: doc.content_type_label ?? null,
        publisher: doc.source_name ?? null,
      };
    })
  );
}

/**
 * Ein eigenes Notebook: Filter wählen die Quellen vorab aus (Postgres-Zeile
 * und Priorität, `notebookFacets.ts`), die Suche läuft nur über sie. Die
 * Priorität wirkt wie im Notebook-Chat als kleiner Bonus in der Sortierung.
 */
async function searchNotebook(
  id: string,
  userId: string,
  input: {
    query: string;
    mode: FindMode;
    limit: number;
    rerank: boolean;
    filters: SubcategoryFilters | undefined;
  },
  deps: PassageSearchDeps
): Promise<TargetPassage[]> {
  const access = await deps.access(id, userId);
  if (!access.exists || !access.canRead) throw new Error(NOT_FOUND);
  const docs = filterNotebookDocs(
    await loadNotebookDocs(id, deps),
    input.filters as Record<string, string | string[]> | undefined
  );
  if (docs.length === 0) return [];
  const byId = new Map(docs.map((d) => [d.row.id, d]));
  const { query, mode, limit, rerank } = input;
  const { passages } = await findPassages(
    { documentIds: [...byId.keys()], query, mode, limit, rerank, userId },
    deps
  );
  const links = await fetchDocumentLinks(
    deps.db,
    passages.map((p) => p.sourceId)
  );
  return passages.map((p) => {
    const doc = byId.get(p.sourceId);
    return {
      ...p,
      score: p.score + priorityBoost(doc?.priority),
      date: doc ? notebookDocDay(doc) : null,
      target: id,
      url: links.get(p.sourceId) ?? null,
    };
  });
}

type ResolvedTarget =
  | { kind: 'collection'; key: string; config: SystemCollectionConfig }
  | { kind: 'notebook'; id: string }
  | { kind: 'error'; target: string; reason: string };

/** Eine System-Sammlung hinter `target`: Schlüssel, System-Id oder Notebook-Slug. */
export function systemCollectionOf(target: string): SystemCollectionConfig | null {
  const direct = getCanonicalByKey(target) ?? getSystemCollectionConfig(target);
  if (direct) return direct;
  const mapped = resolveNotebookCollections([target]);
  return mapped.length === 1 ? (getCanonicalByKey(mapped[0]!) ?? null) : null;
}

function resolveTarget(target: string, input: PassageSearchInput): ResolvedTarget {
  const config = systemCollectionOf(target);
  if (config) {
    return input.allowedCollections.includes(config.key)
      ? { kind: 'collection', key: config.key, config }
      : {
          kind: 'error',
          target,
          reason: `Diese Sammlung steht hier nicht zur Verfügung. Verfügbar: ${input.allowedCollections.join(', ')}.`,
        };
  }
  if (!input.userId) {
    return {
      kind: 'error',
      target,
      reason: `Unbekannte Sammlung. Verfügbar: ${input.allowedCollections.join(', ')}. Eigene Notebooks brauchen die Berechtigung content:read.`,
    };
  }
  return { kind: 'notebook', id: target };
}

export async function searchPassages(
  input: PassageSearchInput,
  deps: PassageSearchDeps = defaultDeps()
): Promise<PassageSearchResult> {
  const query = input.query.trim();
  // `collections` und `notebookIds` sind einzeln auf das Limit geprüft, zusammen
  // können es mehr sein. Was darüber liegt, läuft nicht — und steht in
  // `unavailable`, sonst sähe ein nie durchsuchtes Notebook aus wie „keine Treffer".
  const targets = [...new Set(input.targets)];
  const searched = targets.slice(0, PASSAGE_TARGETS_MAX);
  const limit = Math.min(PASSAGE_LIMIT_MAX, Math.max(1, Math.floor(input.limit ?? 8)));
  const perSource = Math.max(1, Math.floor(input.perSource ?? 2));
  const mode = input.mode ?? 'hybrid';
  const rerank = input.rerank === true;
  const detail = input.detail ?? 'concise';

  const unavailable: PassageSearchResult['unavailable'] = [];
  const resolved = searched.map((t) => resolveTarget(t, input));
  const runs = resolved.map(async (t): Promise<TargetPassage[]> => {
    if (t.kind === 'error') throw new Error(t.reason);
    if (t.kind === 'collection') {
      return await searchCollection(
        t.config,
        { query, mode, filters: input.filters, limit, rerank },
        deps
      );
    }
    return await searchNotebook(
      t.id,
      input.userId!,
      { query, mode, limit, rerank, filters: input.filters },
      deps
    );
  });
  const settled = await Promise.allSettled(runs);

  const all: TargetPassage[] = [];
  settled.forEach((s, i) => {
    const target = searched[i]!;
    if (s.status === 'fulfilled') all.push(...s.value);
    else unavailable.push({ target, reason: (s.reason as Error).message });
  });

  for (const target of targets.slice(PASSAGE_TARGETS_MAX)) {
    unavailable.push({
      target,
      reason: `Nicht durchsucht: höchstens ${PASSAGE_TARGETS_MAX} Ziele je Aufruf — dieses Ziel in einem eigenen Aufruf suchen.`,
    });
  }

  const ranked = all.filter((p) => p.text.trim().length > 0).sort((a, b) => b.score - a.score);
  const picked = spreadAcrossSources(
    ranked.map((p) => ({ ...p, sourceId: `${p.target}\u0000${p.sourceId}`, original: p })),
    limit,
    perSource
  ).map((p) => p.original);
  if (input.sortBy === 'date_desc' || input.sortBy === 'date_asc') {
    const sign = input.sortBy === 'date_asc' ? 1 : -1;
    const day = (p: TargetPassage) => p.date?.slice(0, 10) ?? null;
    // Stabil: gleiches oder fehlendes Datum behält die Relevanzfolge; ohne Datum hinten.
    picked.sort((a, b) => {
      const da = day(a);
      const db = day(b);
      if (da === db) return 0;
      if (da === null) return 1;
      if (db === null) return -1;
      return sign * da.localeCompare(db);
    });
  }

  const results = picked.map((p, i): PassageHit => {
    const text = p.text.trim();
    return {
      ref: buildSourceRef({ url: p.url, documentId: p.sourceId }),
      rank: i + 1,
      title: p.title,
      url: p.url,
      collection: p.target,
      notebookId: p.target,
      sourceId: p.sourceId,
      page: p.pageNumber,
      charStart: p.charStart,
      charEnd: p.charEnd,
      date: isoDateAtPrecision(p.date, p.datePrecision),
      contentType: p.contentType ?? null,
      publisher: p.publisher ?? null,
      score: Math.round(p.score * 1000) / 1000,
      relevance: formatRelevance(p.score),
      matched: p.hasTerm,
      excerpt: passageExcerpt(text, query),
      ...(detail === 'full' ? { text: text.slice(0, FULL_TEXT_MAX) } : {}),
    };
  });

  return { query, targets, resultsCount: results.length, results, unavailable };
}

/** Die Textform für das Modell: je Treffer Kopfzeile, Fundstelle, Auszug. */
export function renderPassages(result: PassageSearchResult): string {
  const lines = result.results.map((r) => {
    const where = [
      r.contentType,
      r.publisher,
      r.date,
      r.page !== null ? `S. ${r.page}` : null,
      r.charStart !== null ? `Zeichen ${r.charStart}–${r.charEnd ?? '?'}` : null,
    ]
      .filter(Boolean)
      .join(', ');
    const head = `[${r.rank}] **${r.title}** (${r.collection}; score ${r.score}${where ? `; ${where}` : ''})${r.url ? ` — ${r.url}` : ''}`;
    const ids = `ref: ${r.ref ?? '—'} · sourceId: ${r.sourceId}`;
    return `${head}\n${ids}\n${r.text ?? r.excerpt}`;
  });
  const gaps = result.unavailable.map((u) => `Nicht durchsucht: ${u.target} — ${u.reason}`);
  if (lines.length === 0) {
    return [gaps.length ? null : 'Keine Treffer.', ...gaps].filter(Boolean).join('\n');
  }
  return [...lines, ...(gaps.length ? ['', ...gaps] : [])].join('\n\n');
}
