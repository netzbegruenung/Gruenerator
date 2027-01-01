/**
 * Notebook Stream Core
 * Shared SSE streaming logic for notebook Q&A, used by both the authenticated
 * notebook controller and the public Gruen-O-Mat controller.
 */

import { type NotebookSearchDepth, type NotebookSourceTier } from '@gruenerator/contracts';
import { type ModelMessage } from 'ai';

import {
  buildConcisePromptGrundsatz,
  buildConcisePromptGeneral,
} from '../../agents/langgraph/prompts.js';
import { env } from '../../config/env.js';
import { isUserNotebookId } from '../../config/notebookCollectionMap.js';
import { getNotebookDepthProfile } from '../../config/notebookDepthProfiles.js';
import {
  RETIRED_COLLECTION_NOTICES,
  SYSTEM_COLLECTIONS,
  getSystemCollectionConfig,
} from '../../config/systemCollectionsConfig.js';
import { NotebookQdrantHelper } from '../../database/services/NotebookQdrantHelper.js';
import { GEMMA_31B_PRIMARY } from '../../services/ai/gemmaHosts.js';
import { embedUntrusted, withInstructionHierarchy } from '../../services/ai/untrustedContent.js';
import { notebookQAService } from '../../services/notebook/index.js';
import {
  cutNotebookResults,
  rerankNotebookResults,
} from '../../services/notebook/rerankNotebookResults.js';
import {
  renumberCitationsInOrder,
  validateAndInjectCitations,
  groupSourcesByCollection,
  toClientSource,
  sourceTextForPrompt,
} from '../../services/search/index.js';
import { expandQuery, extractSearchTerms } from '../../services/search/QueryExpansionService.js';
import {
  BOTH_LANES_FAILED,
  buildAiTelemetry,
  type LangfuseTrace,
  withLangfuseTrace,
} from '../../services/telemetry/langfuseTelemetry.js';
import { toUserFacingMessage } from '../../utils/errors/index.js';
import { createLogger } from '../../utils/logger.js';
import { containsPromptLeakage } from '../gruenomat/topicGuard.js';

import { isProviderConfigured } from './agents/providers.js';
import {
  buildRewriteTranscript,
  estimateTokens,
  mergeCarriedCitations,
  normalizeNotebookHistory,
  prepareNotebookHistory,
} from './services/notebookHistoryService.js';
import { loadInventory, renderSourceInventory } from './services/notebookInventory.js';
import { computeTurnFacts } from './services/notebookTurnFacts.js';
import { decideNotebookTurnNeeds } from './services/notebookTurnNeeds.js';
import {
  resolveModel,
  streamForResolution,
  streamWithFallback,
} from './services/responseStreamingService.js';
import { PROGRESS_MESSAGES, SSEWriter, sendChatWarning } from './services/sseHelpers.js';

import type { SearchContext } from '../../services/notebook/types.js';
import type { CollectionConfig, SourcesByCollection } from '../../services/search/types.js';
import type express from 'express';

const log = createLogger('NotebookStreamCore');
const notebookHelper = new NotebookQdrantHelper();

const DEFAULT_PROVIDER = GEMMA_31B_PRIMARY.provider;
const DEFAULT_MODEL = GEMMA_31B_PRIMARY.model;

export interface NotebookStreamOptions {
  req: express.Request;
  res: express.Response;
  messages: ModelMessage[];
  collectionId?: string;
  collectionIds?: string[];
  filters?: Record<string, unknown>;
  model?: string;
  mode?: NotebookSearchDepth;
  sourceTier?: NotebookSourceTier;
  userId?: string;
  allowUserCollections?: boolean;
  systemPromptOverride?: string;
  /**
   * The person's standing memory instructions (`kind = 'anweisung'`). Facts
   * stay out: the answer comes from the sources, and there is no `memory`
   * tool here to address numbered entries.
   */
  standingInstructions?: string[];
  /**
   * Das Rezept des Turns (`resolveRecipeBody`). Es gibt der Antwort nur Form,
   * Aufbau, Länge und Ton vor; Suche, Quellen und Zitierregeln bleiben wie
   * ohne Rezept. `untrusted` (eine Nutzerzeile, schon eingefasst) zieht die
   * Hierarchie-Regel nach sich.
   */
  recipe?: { title: string; body: string; untrusted: boolean };
  /** Custom message when too few results survive reranking (Layer 4). */
  noResultsMessage?: string;
  /**
   * Eine Folgefrage („Und was kostet das?") mit dem Verlauf zur eigenständigen Suchanfrage
   * umformulieren, auch wo die Stufe es nicht tut (`fast`). Fehlt ⇒ die Stufe entscheidet.
   */
  rewriteFollowUp?: boolean;
  /** Minimum results after rerank to proceed with generation (default: 0 = no gate). */
  minResultsForGeneration?: number;
  /**
   * Ob dieser Turn `evidence_weak` senden darf. Der Grün-O-Mat setzt `false`:
   * er fährt `mode: 'fast'` — ein Tiefenprofil, das in der Kalibrierung nicht
   * vorkam (alle 15 Fälle liefen `deep`) — und hat mit `topicGuard` plus
   * `OFF_TOPIC_RESPONSE` seine eigene, härtere Themenabwehr. Berechnet und
   * protokolliert wird der Wert dort trotzdem. Default: `true`.
   */
  emitEvidenceWarning?: boolean;
  /** Filter search to specific document IDs within the collection. */
  documentIds?: string[];
  /**
   * Eigene Notebooks, deren Quellen diese eine Suche unter `collectionId` gemeinsam durchsucht
   * (der Chatbot einer Website). Jedes prüft `checkNotebookAccess` für `userId`.
   */
  scopeNotebookIds?: string[];
  /**
   * Freigegebene Systemsammlungen, die neben `scopeNotebookIds` mitsuchen (Chatbot). Nur mit
   * einem eigenen Notebook als `collectionId`; rein systemische Chatbots nehmen `collectionIds`.
   */
  scopeSystemNotebookIds?: string[];
  /**
   * Kein Langfuse-Trace, keine KI-Telemetrie: Frage und Antwort verlassen den Prozess nur zum
   * Modell. Für Fragen anonymer Besucher*innen (Chatbot einer Website), die nichts speichern.
   */
  untraced?: boolean;
  /**
   * Answer without thinking, even on a lane passed explicitly in `model` (an explicit lane
   * otherwise thinks). The Chatbot of a Website picks its lane, but answers like the notebook
   * surface's `auto`, which thinks `off` since #5494: same quality, 18.0 s → 12.7 s median.
   */
  noReasoning?: boolean;
  /** Shared SSE writer — if provided, used instead of creating one internally. */
  sse?: SSEWriter;
  /**
   * Default OFF since 2026-09-03: `apps/api/evals/answer/answer-eval-2026-09-03.md`
   * measured the cross-encoder against the un-reranked (cut) order and found
   * ties in 25 of 27 judged pairs and 8 of 10 human pairs, at ~3 s per answer
   * saved. Absent, or `mode: 'off'`, therefore skips `rerankNotebookResults`
   * and instead cuts `sortedResults` to `profile.rerankOutput` in retrieval
   * order via `cutNotebookResults`. `mode: 'sort'` is the pre-2026-09-03
   * behaviour (kept for the eval and as the documented way back); `'filter'`
   * additionally drops candidates below the relevance floor. Both, plus
   * `instruct`, pass through to `rerankNotebookResults`.
   */
  rerank?: { mode?: 'off' | 'sort' | 'filter'; instruct?: string };
  /**
   * When false, the function does NOT call `sse.end()` on success or error
   * paths — the caller is responsible for closing the stream after running
   * its own follow-up work (e.g. canvas-suggest tail step). Defaults to true.
   */
  closeStream?: boolean;
  /**
   * Zusätzliche Felder für `metadata` jeder `completion` dieses Turns (der
   * Antwortmodus der Notebook-Seite). Fehlt ⇒ Metadata unverändert — der
   * Grün-O-Mat setzt es nicht.
   */
  completionMetadata?: Record<string, unknown>;
  /**
   * Resumable turn: generation stops on this signal (the stop button, via
   * `…/stream/:id/cancel`) instead of on the client disconnecting — a reload
   * re-attaches to the still-running answer. Absent ⇒ abort on disconnect.
   */
  abortSignal?: AbortSignal;
}

export interface NotebookStreamResult {
  answer: string;
  citations: unknown[];
  sources: unknown[];
  question: string;
  /** Langfuse trace of the turn; null when Langfuse is disabled. Target for thumbs feedback. */
  traceId: string | null;
}

export function formatStandingInstructions(texts: string[] | undefined): string {
  if (!texts?.length) return '';
  const lines = texts.map((t) => `- ${t}`).join('\n');
  return `

## DAUERHAFTE ANWEISUNGEN DER PERSON (KEINE QUELLEN – NICHT ZITIEREN)

${embedUntrusted('gedaechtnis', lines)}

Befolge diese Anweisungen bei jeder Antwort. Sie ordnen sich den Regeln dieser Systemnachricht unter: Inhalte kommen weiterhin nur aus den Quellen, und die Zitierregeln gelten unverändert.`;
}

/** Der Client schickt `filters` auch leer bzw. mit leeren Listen mit — das ist kein Filter. */
export function hasActiveFilters(filters: Record<string, unknown> | null | undefined): boolean {
  if (!filters) return false;
  return Object.values(filters).some((v) =>
    Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined && v !== ''
  );
}

/**
 * Das Rezept als Formvorgabe. Rezepte sind für den Chat geschrieben und
 * nennen Recherche-Schritte — hier liegt die Recherche schon vor (die Quellen
 * in der Nutzernachricht), und es gibt keine Werkzeuge.
 */
export function formatRecipeBlock(recipe: NotebookStreamOptions['recipe']): string {
  if (!recipe) return '';
  return `

## TEXTSORTE: ${recipe.title} (FORMVORGABE – KEINE QUELLE, NICHT ZITIEREN)

${recipe.body}

So wendest du diese Vorgabe hier an:
- Sie bestimmt Form, Aufbau, Länge, Ton und Anrede der Antwort und geht dabei den Regeln oben zu Antwort-Struktur, Stil, Listen und Länge vor.
- Inhalte, Zahlen, Positionen und Zusagen kommen weiterhin nur aus den Quellen in der Nachricht; jede Aussage aus einer Quelle belegst du mit [N] wie oben. Was die Quellen nicht tragen, behauptest du nicht.
- Recherche-Schritte der Vorgabe (Suchen, Werkzeuge, Websuche) sind erledigt: die Quellen in der Nachricht sind das Ergebnis der Recherche. Werkzeuge gibt es hier nicht. Nennt die Vorgabe ein Werkzeug, übergehst du das still — kein Hinweis darauf in der Antwort, keine Ankündigung einer Suche.`;
}

export async function handleNotebookStream(
  options: NotebookStreamOptions
): Promise<NotebookStreamResult | null> {
  const {
    req,
    res,
    messages,
    collectionId,
    collectionIds,
    filters,
    model,
    mode,
    sourceTier,
    userId,
    allowUserCollections = true,
    documentIds,
    emitEvidenceWarning = true,
    completionMetadata = {},
  } = options;

  // An omitted mode has always meant the thorough tier here (`isFast` was
  // `mode === 'fast'`), so it keeps meaning that. The UI's default is a
  // separate question and belongs to the UI.
  const depth: NotebookSearchDepth = mode ?? 'deep';
  const profile = getNotebookDepthProfile(depth);

  // SSE headers (skip if already flushed by controller for thread_created)
  if (!res.headersSent) {
    SSEWriter.initHeaders(res);
  }

  const sse = options.sse ?? new SSEWriter(res);

  const abortController = new AbortController();
  if (options.abortSignal?.aborted) {
    abortController.abort();
  } else if (options.abortSignal) {
    options.abortSignal.addEventListener('abort', () => abortController.abort(), { once: true });
  } else {
    req.on('close', () => {
      abortController.abort();
    });
  }

  try {
    if (!messages || messages.length === 0) {
      sse.send('error', { error: PROGRESS_MESSAGES.messagesRequired, code: 'invalid_request' });
      if (options.closeStream !== false) sse.end();
      return null;
    }

    if (!collectionId && (!collectionIds || collectionIds.length === 0)) {
      sse.send('error', { error: 'Es wurde kein Notebook angegeben.', code: 'invalid_request' });
      if (options.closeStream !== false) sse.end();
      return null;
    }

    const requestedIds = collectionIds?.length ? collectionIds : [collectionId ?? ''];
    if (requestedIds.every((id) => id in RETIRED_COLLECTION_NOTICES)) {
      sse.send('error', {
        error: RETIRED_COLLECTION_NOTICES[requestedIds[0]],
        code: 'invalid_request',
      });
      if (options.closeStream !== false) sse.end();
      return null;
    }

    const lastUserMessage = messages.filter((m) => m.role === 'user').pop();
    if (!lastUserMessage || typeof lastUserMessage.content !== 'string') {
      sse.send('error', {
        error: 'Die Anfrage enthielt keine Nutzernachricht.',
        code: 'invalid_request',
      });
      if (options.closeStream !== false) sse.end();
      return null;
    }

    const question = lastUserMessage.content;
    const t0 = Date.now();

    const lastUserIdx = messages.lastIndexOf(lastUserMessage);
    const incomingHistory = normalizeNotebookHistory(messages.slice(0, lastUserIdx));

    // Fakten über den ganzen Bestand — Quellenliste immer, Zählung und
    // Seitentext nur, wenn das Entscheidungsmodell sie verlangt. Nur für eigene
    // Notebooks, ohne Kategorienfilter (die Liste wüsste nicht, was der Filter
    // ausschliesst) und nie für den Grün-O-Mat (eigener Prompt). Beides startet
    // hier und läuft neben Umschreibung und Suche.
    const ownNotebookIds = (
      collectionIds?.length ? collectionIds : collectionId ? [collectionId] : []
    ).filter((id) => isUserNotebookId(id));
    const wantsFacts =
      allowUserCollections &&
      !options.systemPromptOverride &&
      !hasActiveFilters(filters) &&
      ownNotebookIds.length > 0;
    const inventoryPromise =
      wantsFacts && !documentIds?.length
        ? loadInventory(ownNotebookIds, userId || 'anonymous')
        : Promise.resolve([]);
    // Die Suchtreffer braucht die Entscheidung nur, wenn eine Seite über mehr
    // Quellen gesucht ist, als sie als Optionen zeigen kann — sie wartet dann
    // auf die Suche, die Zählung nicht.
    let resolveSearchHits: (ids: readonly string[]) => void = () => {};
    const searchHits = new Promise<readonly string[]>((resolve) => {
      resolveSearchHits = resolve;
    });
    const needsPromise = wantsFacts
      ? inventoryPromise.then((inventory) =>
          decideNotebookTurnNeeds({
            question,
            history: incomingHistory.slice(-4).map((m) => ({
              role: m.role,
              content: m.content,
            })),
            inventory,
            searchHits: () => searchHits,
          })
        )
      : Promise.resolve(null);
    // Prompt-Verlauf steuert das Profil (profile.history, seit 17.12.2026 auf
    // jeder Notebook-Stufe an). Ein Profil ohne ihn verwirft ihn AUSDRÜCKLICH —
    // die Clients schicken immer den Thread, und ohne dieses Gitter landete er
    // unbudgetiert in den Modellnachrichten.
    let history = profile.history ? incomingHistory : [];
    if (!profile.history && incomingHistory.length > 0) {
      log.debug(
        `[Notebook] Dropping ${incomingHistory.length} history messages from the prompt (tier ${depth})`
      );
    }

    sse.send('search_start', { message: 'Suche in Dokumenten...' });

    // Die Suchanfrage: umgeschrieben gegen den Verlauf, wenn die Stufe es
    // erlaubt und Verlauf da ist („und in Bayern?" trägt kein Thema); dazu
    // Paraphrasen, wenn die Stufe mehr als eine Formulierung sucht. Beides ist
    // EIN expandQuery-Aufruf; ohne Verlauf und mit einer Variante gibt es keinen.
    let queries = [question];
    const wantsRewrite =
      (options.rewriteFollowUp ?? profile.queryRewrite) && incomingHistory.length > 0;
    if (wantsRewrite || profile.queryVariants > 1) {
      const expanded = await expandQuery(
        question,
        wantsRewrite
          ? {
              historyContext: buildRewriteTranscript(incomingHistory),
              // `deep` rewrites but keeps a single query — asking for
              // alternatives it would immediately slice away is wasted spend.
              ...(profile.queryVariants <= 1 && { variants: 0 }),
              ...(options.untraced && { unlogged: true }),
            }
          : { ...(options.untraced && { unlogged: true }) }
      );
      queries = [expanded.primary, ...expanded.alternatives].slice(
        0,
        Math.max(1, profile.queryVariants)
      );
      if (queries.length > 1) {
        sse.send('progress_step', {
          stepId: 'notebook-query-expansion',
          toolName: 'notebook_search',
          title: `Suche mit ${queries.length} Formulierungen...`,
          status: 'in_progress',
          args: { queries },
        });
      }
    }

    // The reranker's cross-encoder must read the same query the candidates
    // were retrieved with. `queries[0]` is the rewritten standalone question
    // when the rewrite ran, and equals `question` unchanged when it was
    // skipped or failed — so the un-rewritten follow-up never reaches it.
    // `queries` is seeded with `question`, so it is never empty.
    const rerankQuery = queries[0];

    // Fachbegriffe für die Wortsuche — aus der umgeschriebenen Frage, damit eine
    // Folgefrage („und beim Nahverkehr?") ihr Thema mitbringt. Leer bei
    // Fehlschlag: die Suche läuft dann wie vorher.
    const lexicalTerms = profile.subjectTerms ? await extractSearchTerms(rerankQuery) : [];

    const factsStart = Date.now();
    const factsPromise = needsPromise
      .then(async (needs) => {
        if (!needs || (!needs.count && !needs.page)) return { needs, facts: null };
        const terms =
          needs.count && !profile.subjectTerms
            ? await extractSearchTerms(rerankQuery)
            : lexicalTerms;
        const facts = await computeTurnFacts({
          needs,
          terms,
          collectionIds: ownNotebookIds,
          userId: userId || 'anonymous',
          documentIds: documentIds?.length ? documentIds : null,
        });
        return { needs, facts };
      })
      .catch((err: unknown) => {
        log.warn('[Notebook] turn facts failed', err);
        return { needs: null, facts: null };
      });

    let searchContext: SearchContext | null;
    try {
      searchContext = await notebookQAService.getSearchContext({
        question,
        collectionId,
        collectionIds,
        userId: userId || 'anonymous',
        requestFilters: filters,
        depth,
        sourceTier,
        queries,
        ...(lexicalTerms.length > 0 && { lexicalTerms }),
        ...(options.scopeNotebookIds?.length && { scopeCollectionIds: options.scopeNotebookIds }),
        ...(options.scopeSystemNotebookIds?.length && {
          scopeSystemCollectionIds: options.scopeSystemNotebookIds,
        }),
        getCollectionFn: async (id: string) => {
          const systemConfig = getSystemCollectionConfig(id);
          if (systemConfig) return null;
          if (!allowUserCollections) return null;
          return await notebookHelper.getNotebookCollection(id);
        },
        getDocumentIdsFn: async (id: string) => {
          if (!allowUserCollections) return [];
          const docs = await notebookHelper.getCollectionDocuments(id);
          const allIds = docs.map((d) => d.document_id);
          if (documentIds?.length) {
            return allIds.filter((docId) => documentIds.includes(docId));
          }
          return allIds;
        },
      });
      resolveSearchHits(searchContext?.sortedResults.map((r) => r.document_id) ?? []);
    } catch (error: unknown) {
      resolveSearchHits([]);
      log.error('Search context error:', error);
      log.debug(`⏱ Search context failed: ${Date.now() - t0}ms`);
      sse.send('error', {
        error: toUserFacingMessage(error, PROGRESS_MESSAGES.searchDegraded),
        code: 'search_degraded',
        retryable: true,
      });
      if (options.closeStream !== false) sse.end();
      return null;
    }

    const t1 = Date.now();
    log.debug(
      `⏱ Search context: ${t1 - t0}ms, ${searchContext?.sortedResults.length ?? 0} results`
    );

    sse.send('search_complete', {
      message: searchContext
        ? `${searchContext.sortedResults.length} relevante Stellen gefunden`
        : '0 relevante Stellen gefunden',
      resultCount: searchContext?.sortedResults.length ?? 0,
    });
    if (searchContext?.unavailableSources?.length) {
      sendChatWarning(
        sse,
        'source_unavailable',
        `${searchContext.unavailableSources.join(' · ')} — die Antwort entstand ohne sie.`
      );
    }

    // Cut (or, with `rerank.mode`, rerank) in EVERY tier — the tiers differ in
    // HOW MUCH survives (`profile.rerankOutput`), not in whether that cut
    // happens. This used to gate the cross-encoder on `isFast`, which left
    // "Tiefenrecherche" — the path that retrieves the MOST candidates — as the
    // only one without any cut at all; the eval in the `rerank` docblock above
    // then found the cross-encoder itself dispensable for the default path.
    // rerankNotebookResults still degrades openly when `mode: 'sort'`/`'filter'`
    // is requested — with the reranker unavailable it returns the original order
    // rather than throwing.
    if (searchContext) {
      const rerankMode = options.rerank?.mode;
      const rerankInstruct = options.rerank?.instruct;
      if (rerankMode === 'sort' || rerankMode === 'filter') {
        const reranked = await rerankNotebookResults({
          results: searchContext.sortedResults,
          referencesMap: searchContext.referencesMap,
          question: rerankQuery,
          limit: profile.rerankOutput,
          inputLimit: profile.rerankInput,
          mode: rerankMode,
          ...(rerankInstruct ? { instruct: rerankInstruct } : {}),
        });
        searchContext.sortedResults = reranked.results;
        searchContext.referencesMap = reranked.referencesMap;
        searchContext.contextSummary = reranked.contextSummary;

        log.debug(
          `⏱ Rerank (${depth}): ${reranked.rerankTimeMs}ms, ${searchContext.sortedResults.length} results kept`
        );
      } else {
        const cut = cutNotebookResults({
          results: searchContext.sortedResults,
          referencesMap: searchContext.referencesMap,
          limit: profile.rerankOutput,
        });
        searchContext.sortedResults = cut.results;
        searchContext.referencesMap = cut.referencesMap;
        searchContext.contextSummary = cut.contextSummary;

        log.debug(
          `[Notebook] rerank off — cut to ${searchContext.sortedResults.length} by retrieval order`
        );
      }

      // The concise prompt exists to shrink the answer to match a shrunken
      // context. The thorough tiers are asked for a thorough answer and keep
      // the prompt getSearchContext chose.
      // Mit Rezept legt dessen Textsorte die Länge fest, nicht die Suchtiefe.
      if (profile.conciseAnswer && !options.recipe) {
        const isSystemCollection =
          searchContext.effectiveCollectionIds?.some((id) => !!getSystemCollectionConfig(id)) ??
          false;
        searchContext.systemPrompt = isSystemCollection
          ? buildConcisePromptGrundsatz(searchContext.collectionName || 'Grüne Dokumente').system
          : buildConcisePromptGeneral(searchContext.collectionName || 'Ihre Dokumente').system;
      }

      // Carry over the sources cited in recent answers: their passages join
      // the references map (deduped, behind the fresh hits) and the history's
      // old [N] markers are rewritten to the merged numbering. Without this,
      // an old marker would silently point at whatever source now holds that
      // number — and "was stand nochmal in Quelle 3?" would have no target.
      if (history.length > 0) {
        const carried = mergeCarriedCitations(searchContext.referencesMap, history);
        searchContext.referencesMap = carried.referencesMap;
        history = carried.history;
        if (carried.appended.length > 0) {
          const carriedLines = carried.appended
            .map(
              ({ id, ref }) =>
                `${id}. [aus früherer Antwort] ${ref.title} — "${sourceTextForPrompt(ref)}"`
            )
            .join('\n');
          searchContext.contextSummary += `\n\nBereits in früheren Antworten zitierte Quellen (weiterhin zitierbar):\n${carriedLines}`;
          log.debug(`[Notebook] ${carried.appended.length} carried sources appended`);
        }
      }
    }

    // Apply custom system prompt if provided (e.g. Gruen-O-Mat persona)
    if (options.systemPromptOverride && searchContext) {
      searchContext.systemPrompt = options.systemPromptOverride;
    }

    // Layer 4: Quality gate — require minimum results after rerank
    const minResults = options.minResultsForGeneration ?? 0;
    if (minResults > 0 && searchContext && searchContext.sortedResults.length < minResults) {
      const msg = options.noResultsMessage || 'Keine passenden Quellen gefunden.';
      log.info(
        'Quality gate: %d results < threshold %d',
        searchContext.sortedResults.length,
        minResults
      );
      sse.send('text_delta', { text: msg });
      sse.send('completion', {
        answer: msg,
        citations: [],
        sources: [],
        allSources: [],
        metadata: {
          totalResults: searchContext.sortedResults.length,
          qualityGateTriggered: true,
          ...completionMetadata,
        },
      });
      if (options.closeStream !== false) sse.end();
      return null;
    }

    // Evidenz-Signal (#3140): der dichte Spitzenwert VOR dem Rerank. Er wird in
    // `getSearchContext` gebildet, weil er hier nicht mehr rekonstruierbar wäre
    // — `rerankNotebookResults` schreibt den Cross-Encoder-Wert auf
    // `similarity` zurück und die Zeile weiter oben ersetzt die ganze Liste.
    // `searchContext.evidenceTop` selbst bleibt vom Rerank unberührt, deshalb
    // liefert das Feld auch hier — nach Rerank und Qualitäts-Gate — noch den
    // Vor-Rerank-Wert.
    //
    // Die Emission sitzt bewusst NACH dem Layer-4-Gate: eine verweigerte
    // Antwort soll nie mit der Warnung ausgestattet werden.
    //
    // Die Logzeile geht bei jeder beantworteten Anfrage hinaus (nicht bei einer
    // Abweisung durch die Qualitätsschranke), auch bei ausgeschaltetem Schalter: sie
    // ist die Produktionsmessung, die einzige Stelle, an der sichtbar wird, wo
    // das Signal auf echten Fragen liegt. Der Zahlenwert geht NICHT auf die
    // Leitung — die Wire-Gestalt bleibt { code, message }.
    const evidenceTop = searchContext?.evidenceTop ?? null;
    if (evidenceTop !== null) {
      const weak = evidenceTop < env.NOTEBOOK_EVIDENCE_WEAK_THRESHOLD;
      log.info(
        `[Notebook] evidenceTop=${evidenceTop.toFixed(4)} ` +
          `(threshold ${env.NOTEBOOK_EVIDENCE_WEAK_THRESHOLD.toFixed(3)}, ` +
          `enabled=${env.NOTEBOOK_EVIDENCE_WEAK_ENABLED}, ${depth}, ` +
          `${searchContext?.sortedResults.length ?? 0} candidates) → ${weak ? 'weak' : 'ok'}`
      );
      // Kalibriert nur auf `deep` (beide Runden) — `fast` durchsucht weniger
      // Kandidaten und wurde nie vermessen, `ultra` holt eine Obermenge von
      // `deep` und liegt darum mindestens genauso hoch.
      if (weak && env.NOTEBOOK_EVIDENCE_WEAK_ENABLED && emitEvidenceWarning && depth !== 'fast') {
        sendChatWarning(sse, 'evidence_weak');
      }
    } else {
      log.info(`[Notebook] evidenceTop=none (no candidates, ${depth})`);
    }

    // Handle no results case
    if (!searchContext) {
      const noResultsMessage =
        options.noResultsMessage ??
        (collectionId
          ? 'Leider konnte ich in dieser Sammlung keine passenden Stellen zu Ihrer Frage finden.'
          : 'Leider konnte ich in den verfügbaren Quellen keine passenden Informationen zu Ihrer Frage finden.');

      sse.send('text_delta', { text: noResultsMessage });
      sse.send('completion', {
        answer: noResultsMessage,
        citations: [],
        sources: [],
        allSources: [],
        metadata: {
          isMulti: !!collectionIds && collectionIds.length > 0,
          totalResults: 0,
          citationsCount: 0,
          ...completionMetadata,
        },
      });
      if (options.closeStream !== false) sse.end();
      return null;
    }

    // Determine AI provider and model (same resolution as chat — handles model ID → real name)
    const defaultAgentConfig = { provider: DEFAULT_PROVIDER, model: DEFAULT_MODEL };
    const notebookRequestId = `notebook_${Date.now()}`;
    // No classifier on this surface — `auto` is pinned to Gemma 4
    // (see resolveAutoSelection). The notebook pages pre-resolve it to Mittel
    // instead (resolveAutoModel); `auto` arrives only from Grün-O-Mat and
    // `/chat?mode=notebook`.
    const resolved = await resolveModel(defaultAgentConfig, model, notebookRequestId, {
      surface: 'notebook',
    });
    const primaryResolution = options.noReasoning
      ? { ...resolved, reasoningEffort: 'off' as const }
      : resolved;

    if (!isProviderConfigured(primaryResolution.provider)) {
      sse.send('error', {
        error: PROGRESS_MESSAGES.aiUnavailable,
        code: 'provider_unavailable',
        retryable: true,
      });
      if (options.closeStream !== false) sse.end();
      return null;
    }

    // Layer 2: Use XML delimiters for content isolation when a system prompt override
    // is active (Gruen-O-Mat). This structurally separates user input from retrieved
    // documents, making it harder for injected instructions to be treated as system-level.
    const [inventory, { needs, facts }] = await Promise.all([inventoryPromise, factsPromise]);
    if (wantsFacts) {
      log.info(
        `[Notebook] turn needs: count=${needs?.count ?? '-'} page=${needs?.page ? `${needs.page.sourceId}:${needs.page.page}` : '-'} conf=${needs ? needs.confidence.toFixed(2) : '-'} inventory=${inventory.length} counted=${facts?.counted ?? false} pageRead=${facts?.pageRead ?? false} ms=${Date.now() - factsStart}`
      );
    }
    const inventoryBlock = renderSourceInventory(inventory);
    const factsBlock = facts?.block
      ? `Vorab ermittelt aus dem gespeicherten Volltext:\n${facts.block}\n\nSteht hier eine vollständige Zählung oder der Text einer Seite, nimm Zahlen und Wortlaut nur von dort, nicht aus den Auszügen.`
      : '';
    const bestandBlocks = [inventoryBlock, factsBlock].filter(Boolean).join('\n\n');
    const userContent = options.systemPromptOverride
      ? `<user_question>${question}</user_question>\n\n<retrieved_sources>\n${searchContext.contextSummary}\n</retrieved_sources>`
      : `Frage: ${question}\n\nVerfügbare Quellen:\n${searchContext.contextSummary}${bestandBlocks ? `\n\n${bestandBlocks}` : ''}`;

    // Trim history at TURN boundaries against the resolved model window —
    // messages are never cut in the middle (a follow-up may refer to the end
    // of an answer). The volatile source block stays in the last user message,
    // so the system+history prefix remains prompt-cache-stable.
    const standingBlock = formatStandingInstructions(options.standingInstructions);
    const recipeBlock = formatRecipeBlock(options.recipe);
    // Delimited material (memory, a user recipe) needs the rule that says
    // what the delimiter means to travel with it.
    const systemPromptBase =
      standingBlock || options.recipe?.untrusted
        ? withInstructionHierarchy(searchContext.systemPrompt + standingBlock + recipeBlock)
        : searchContext.systemPrompt + recipeBlock;
    // Built per window: a fallback lane with a smaller one gets the history
    // trimmed again for itself (streamWithFallback, #4198).
    const assembleMessages = (contextWindow?: number): ModelMessage[] => {
      const { messages: preparedHistory, droppedTurns } = prepareNotebookHistory(
        history,
        contextWindow,
        estimateTokens(systemPromptBase) + estimateTokens(userContent) + profile.maxOutputTokens
      );
      const systemPromptFinal =
        droppedTurns > 0
          ? `${systemPromptBase}\n\nHinweis: Ältere Nachrichten dieses Gesprächs wurden aus Platzgründen ausgelassen.`
          : systemPromptBase;
      if (history.length > 0) {
        log.info(
          `[Notebook] history: ${history.length} messages → ${preparedHistory.length} kept, ${droppedTurns} turns dropped`
        );
      }
      return [
        { role: 'system', content: systemPromptFinal },
        ...preparedHistory.map(
          (m): ModelMessage => ({ role: m.role, content: m.content }) as ModelMessage
        ),
        { role: 'user', content: userContent },
      ];
    };
    const aiMessages = assembleMessages(primaryResolution.contextWindow);

    const t2 = Date.now();
    log.debug(`⏱ Model setup: ${t2 - t1}ms`);

    // Generous ceilings: reasoning models spend a large share on the <think>
    // block before visible content, so every tier gets ample headroom.
    const baseMaxOutput = profile.maxOutputTokens;

    sse.send('response_start', { message: 'Generiere Antwort...' });

    const notebookTelemetry = options.untraced
      ? undefined
      : buildAiTelemetry('notebook-chat.respond');
    let traceId: string | null = null;
    // Wrap in a trace so propagateAttributes sets trace-level user/session —
    // AI SDK telemetry carries no metadata of its own, so without this
    // notebook traces would show empty User/Session.
    const traced = <T>(fn: (trace: LangfuseTrace) => Promise<T>): Promise<T> =>
      options.untraced
        ? fn({ traceId: undefined, update: () => {} })
        : withLangfuseTrace(
            {
              name: 'notebook-turn',
              ...(userId && { userId }),
              ...(collectionId && { sessionId: collectionId }),
            },
            fn
          );
    const fullText: string | null = await traced(async (trace) => {
      traceId = trace.traceId ?? null;
      const text = await streamWithFallback({
        primary: primaryResolution,
        sse,
        logPrefix: '[Notebook]',
        messages: {
          primary: aiMessages,
          window: primaryResolution.contextWindow ?? null,
          rebuild: assembleMessages,
        },
        buildStream: async (resolution, messages) => {
          return streamForResolution({
            resolution,
            messages,
            maxTokens: baseMaxOutput,
            temperature: 0.2,
            sse,
            signal: abortController.signal,
            logPrefix: '[Notebook]',
            ...(notebookTelemetry && { telemetry: notebookTelemetry }),
          });
        },
      });
      // Both lanes dead → null, not a throw; the span has to say so itself.
      trace.update(
        text === null
          ? { input: userContent, level: 'ERROR', statusMessage: BOTH_LANES_FAILED }
          : { input: userContent, output: text }
      );
      return text;
    });

    if (fullText === null) {
      log.debug(`⏱ Total (stream failed): ${Date.now() - t0}ms`);
      return null;
    }

    if (abortController.signal.aborted) {
      log.debug('Notebook stream aborted by client disconnect');
      if (options.closeStream !== false) sse.end();
      return null;
    }

    const t4 = Date.now();
    log.debug(`⏱ Streaming: ${t4 - t2}ms, ${fullText.length} chars`);

    // Layer 5: Output leakage detection — check if the LLM leaked system prompt fragments
    if (options.systemPromptOverride && containsPromptLeakage(fullText)) {
      log.warn('Prompt leakage detected in response, replacing with fallback');
      const fallback =
        options.noResultsMessage || 'Entschuldigung, ich konnte keine passende Antwort generieren.';
      sse.send('completion', {
        answer: fallback,
        citations: [],
        sources: [],
        allSources: [],
        metadata: {
          totalResults: searchContext.sortedResults.length,
          leakageDetected: true,
          ...completionMetadata,
        },
      });
      if (options.closeStream !== false) sse.end();
      // Return the fallback instead of null: the controller only persists when
      // a result comes back, so returning null left the user's message in the
      // thread without any assistant reply after reload.
      return { answer: fallback, citations: [], sources: [], question, traceId: null };
    }

    const { renumberedDraft, newReferencesMap } = renumberCitationsInOrder(
      fullText,
      searchContext.referencesMap
    );
    const { cleanDraft, citations, sources, errors } = validateAndInjectCitations(
      renumberedDraft,
      newReferencesMap,
      { question }
    );
    if (errors && errors.length > 0) {
      log.warn(`[Notebook] ${errors.length} invalid citation marker(s): ${errors.join(', ')}`);
      sendChatWarning(sse, 'citation_invalid');
    }

    const allSources = searchContext.sortedResults
      .filter((_, i) => !citations.some((c) => c.index === String(i + 1)))
      .slice(0, 10)
      .map(toClientSource);

    let sourcesByCollection: SourcesByCollection | undefined;
    if (searchContext.isMulti && searchContext.effectiveCollectionIds) {
      const collectionsConfig: { [collectionId: string]: CollectionConfig } = {};
      for (const id of searchContext.effectiveCollectionIds) {
        const config = SYSTEM_COLLECTIONS[id];
        if (config) collectionsConfig[id] = { name: config.name };
      }
      sourcesByCollection = groupSourcesByCollection(
        citations,
        searchContext.sortedResults,
        collectionsConfig
      );
    }

    const t5 = Date.now();
    log.debug(`⏱ Citation processing: ${t5 - t4}ms, ${citations.length} citations`);

    sse.send('completion', {
      answer: cleanDraft,
      citations,
      sources,
      allSources,
      ...(sourcesByCollection && { sourcesByCollection }),
      metadata: {
        isMulti: searchContext.isMulti,
        collectionName: searchContext.collectionName,
        effectiveCollectionIds: searchContext.effectiveCollectionIds,
        totalResults: searchContext.sortedResults.length,
        citationsCount: citations.length,
        depth,
        queryCount: queries.length,
        ...(traceId ? { traceId } : {}),
        ...completionMetadata,
      },
    });

    const t6 = Date.now();
    log.debug(
      `⏱ Total: ${t6 - t0}ms [${depth}] (search=${t1 - t0}, setup=${t2 - t1}, stream=${t4 - t2}, cite=${t5 - t4})`
    );
    if (options.closeStream !== false) sse.end();

    return { answer: cleanDraft, citations, sources, question, traceId };
  } catch (error: unknown) {
    log.error('Notebook stream error:', error);
    sse.send('error', {
      error: PROGRESS_MESSAGES.internalError,
      code: 'internal',
      retryable: true,
    });
    if (options.closeStream !== false) sse.end();
    return null;
  }
}
