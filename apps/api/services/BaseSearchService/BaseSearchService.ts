/**
 * Base Search Service - Template method pattern for search services
 *
 * Provides shared utilities and template methods for all search implementations.
 * Eliminates code duplication while allowing customization through inheritance.
 */

import { vectorConfig } from '../../config/vectorConfig.js';
import {
  SearchError,
  DatabaseError,
  createErrorHandler,
  toUserFacingMessage,
} from '../../utils/errors/index.js';
import { createCache } from '../../utils/redis/index.js';
import {
  InputValidator,
  ValidationError,
  simpleHash as hashString,
} from '../../utils/validation/index.js';
import { mistralEmbeddingService } from '../mistral/index.js';
import { coverageTerms, matchedQueryTerms } from '../search/queryCoverage.js';
import { rerankPipeline } from '../search/rerankPipeline.js';
import { normalizeQuery, containsNormalized } from '../text/index.js';

import {
  calculateEnhancedDocumentScore,
  calculateHybridDocumentScore,
  calculateDynamicThreshold,
  calculateStaticDocumentScore,
  calculateStaticThreshold,
  applyMMRSelection,
} from './scoring.js';
import {
  looksLikeTOC,
  extractMatchedExcerpt,
  needsTrailingEllipsis,
  trimToSentenceBoundary,
  deduplicateParagraphs,
} from './textUtils.js';

import type {
  SearchParams,
  ValidatedSearchParams,
  SearchFilters,
  SearchOptions,
  SearchResponse,
  RawChunk,
  ChunkData,
  TransformedChunk,
  DocumentData,
  DocumentResult,
  EnhancedScore,
  SimilarChunkParams,
  HybridChunkParams,
  RPCParams,
  Cache,
  ErrorHandler,
  BaseSearchServiceOptions,
  MMROptions,
} from './types.js';

/**
 * Abzug für Dokumente, deren Titel den gesuchten Begriff nicht trägt. Klein
 * genug, dass er nur Gleichstände entscheidet — Dokumentscores laufen in einen
 * Deckel bei 1.0, und dahinter steht sonst die Einfügereihenfolge.
 */
/**
 * Höchster Anteil der Pool-Abschnitte, in dem ein Fachbegriff der Frage stehen
 * darf, um noch als Begriffstreffer zu zählen (#5341). Gemessen 04.11.2026 an
 * einem Notebook mit 654 Abschnitten: Fachbegriffe 0,3–4,4 % („Wärmepumpe",
 * „Bundesfrauenrat"), Gattungswörter 36–46 % („Beschlüsse", „Partei").
 */
const LEXICAL_TERM_MAX_POOL_SHARE = 0.1;

const NO_TITLE_MATCH_TIE_BREAK = 0.02;

/**
 * Unter dieser Poolgrösse lohnt der Cross-Encoder nicht — `rerankPipeline`
 * überspringt bei ≤2 ohnehin, und bei drei Chunks entscheidet der Deckel je
 * Dokument (10) sowieso nichts weg.
 */
const CHUNK_RERANK_MIN_POOL = 3;

/**
 * Wie viele Chunks der Cross-Encoder je Suche zu sehen bekommt.
 *
 * Drei Mal `CONTENT_MAX_CHUNKS_PER_DOC` (10), damit die Bewertung die
 * Vorauswahl wirklich umsortieren kann statt sie nur zu bestätigen. Nach oben
 * begrenzt, weil eine Anfrage sonst mit der Dokumentlänge wächst: ein
 * 100-seitiges PDF liegt bei ~200 Chunks, und `RERANK_TIMEOUT_MS` sind 8 s für
 * den ganzen Aufruf.
 *
 * Der Standard-`RERANK_INPUT_LIMIT` (16) passt hier nicht: er ist für
 * DOKUMENT-Kandidaten gedacht. Live am 24.08.2026 hatte ein einzelnes
 * 8-Seiten-PDF exakt 16 Chunks — die Decke wäre schon bei einer Datei bindend
 * gewesen.
 */
const CHUNK_RERANK_POOL_MAX = 30;

// Re-export SearchError for backward compatibility
export { SearchError };

/**
 * Base search service providing common search functionality
 */
export class BaseSearchService {
  serviceName: string;
  defaultLimit: number;
  defaultThreshold: number;
  maxLimit: number;
  chunkMultiplier: number;
  errorHandler: ErrorHandler;
  cache: Cache;

  constructor(options: BaseSearchServiceOptions = {}) {
    this.serviceName = options.serviceName || 'BaseSearch';

    // Use centralized configuration with option overrides
    const searchConfig = vectorConfig.get('search');
    const loggingConfig = vectorConfig.get('logging');

    this.defaultLimit = options.defaultLimit || searchConfig.defaultLimit;
    this.defaultThreshold = options.defaultThreshold || searchConfig.defaultThreshold;
    this.maxLimit = searchConfig.maxLimit;
    this.chunkMultiplier = searchConfig.chunkMultiplier;

    // Initialize error handler
    const logLevel = (options.logLevel || loggingConfig.level || 'error') as
      'error' | 'warn' | 'info' | 'debug';
    this.errorHandler = createErrorHandler(this.serviceName, {
      enableTelemetry: options.enableTelemetry !== false && loggingConfig.enableTelemetry,
      logLevel,
    }) as ErrorHandler;

    // Initialize cache for search results
    const cacheConfig = vectorConfig.getCacheConfig(
      (options.cacheType || 'baseService') as 'searchResults' | 'baseService'
    );
    this.cache = createCache.general({
      name: `${this.serviceName}Cache`,
      maxSize: options.cacheSize || cacheConfig.maxSize,
      ttl: options.cacheTTL || cacheConfig.ttl,
    });
  }

  /**
   * Perform vector similarity search with common logic
   */
  async performSimilaritySearch(params: SearchParams): Promise<SearchResponse> {
    try {
      // Validate and sanitize parameters
      const validatedParams = this.validateSearchParams(params);
      const { query, userId, filters, options } = validatedParams;

      console.log(`[${this.serviceName}] Performing similarity search (${query.length} chars)`);

      // Check cache first
      if (options.useCache) {
        const cacheKey = this.generateCacheKey(validatedParams);
        const cached = this.cache.get(cacheKey) as SearchResponse | undefined;
        if (cached) {
          console.log(`[${this.serviceName}] Cache hit for query (${query.length} chars)`);
          return cached;
        }
      }

      // Generate query embedding
      const queryEmbedding = await this.generateQueryEmbedding(query, options);
      console.log(
        `[${this.serviceName}] Query embedding generated (dims=${queryEmbedding?.length || 'n/a'})`
      );

      // Calculate dynamic threshold
      const threshold = options.threshold ?? this.calculateDynamicThreshold(query);

      // Find similar chunks
      const chunks = await this.findSimilarChunks({
        embedding: queryEmbedding,
        userId,
        filters,
        limit: Math.round((options.limit ?? 10) * this.chunkMultiplier),
        threshold,
        query,
      });
      console.log(`[${this.serviceName}] Retrieved ${chunks.length} chunks from vector search`);

      // Handle empty results
      if (chunks.length === 0) {
        return this.handleEmptyResults(query, options, userId);
      }

      // Group and rank results
      const results = await this.groupAndRankResults(chunks, options.limit ?? 10, query);

      // Build response
      const response: SearchResponse = {
        success: true,
        results,
        query: query.trim(),
        searchType: this.getSearchType(),
        message: `Found ${results.length} relevant document(s)`,
        metadata: {
          searchService: this.serviceName,
          totalChunks: chunks.length,
          threshold,
          cached: false,
        },
      };

      // Cache the result
      if (options.useCache) {
        const cacheKey = this.generateCacheKey(validatedParams);
        this.cache.set(cacheKey, response);
      }

      console.log(`[${this.serviceName}] Found ${results.length} results (${query.length} chars)`);
      return response;
    } catch (error) {
      const errorResponse: SearchResponse = this.errorHandler.handle(error as Error, {
        operation: 'similarity_search',
        query: params.query,
        userId: params.userId,
        returnResponse: true,
      }) as SearchResponse;
      return errorResponse;
    }
  }

  /**
   * Perform hybrid search combining vector similarity with text matching
   */
  async performHybridSearch(params: SearchParams): Promise<SearchResponse> {
    try {
      // Validate and sanitize parameters
      const validatedParams = this.validateSearchParams(params);
      const { query, userId, filters, options } = validatedParams;

      console.log(`[${this.serviceName}] Performing hybrid search (${query.length} chars)`);

      // Check cache first
      if (options.useCache) {
        const cacheKey = this.generateCacheKey({
          ...validatedParams,
          searchType: 'hybrid',
        } as ValidatedSearchParams & { searchType: string });
        const cached = this.cache.get(cacheKey) as SearchResponse | undefined;
        if (cached) {
          console.log(`[${this.serviceName}] Cache hit for hybrid query (${query.length} chars)`);
          return cached;
        }
      }

      // Generate query embedding for vector component
      const queryEmbedding = await this.generateQueryEmbedding(query, options);

      // Calculate dynamic threshold
      const threshold = options.threshold ?? this.calculateDynamicThreshold(query);

      // Import keyword extractor for text component
      const { keywordExtractor } = await import('./KeywordExtractor.js');
      const searchPatterns = keywordExtractor.generateSearchPatterns(query);

      // Execute hybrid search
      const chunks = await this.findHybridChunks({
        embedding: queryEmbedding,
        query,
        searchPatterns,
        userId,
        filters,
        limit: Math.round((options.limit ?? 10) * this.chunkMultiplier),
        threshold,
        hybridOptions: {
          vectorWeight: options.vectorWeight ?? 0.4,
          textWeight: options.textWeight ?? 0.5,
          useRRF: options.useRRF ?? false,
          rrfK: options.rrfK ?? 60,
          recallLimit: options.recallLimit,
          sparseQueryVector: options.sparseQueryVector,
          lexicalTerms: options.lexicalTerms,
        },
      });

      // Handle empty results
      if (chunks.length === 0) {
        return this.handleEmptyResults(query, options, userId);
      }

      // Group and rank results with hybrid scoring
      let rerankDegraded = false;
      const results = await this.groupAndRankHybridResults(chunks, options.limit ?? 10, query, {
        applyMMR: true,
        mmrLambda: 0.7,
        ...(options.lexicalTerms?.length && { lexicalTerms: options.lexicalTerms }),
        ...(options.rerankChunks === true && {
          rerankChunks: true,
          onRerankDegraded: () => {
            rerankDegraded = true;
          },
        }),
      });

      // Build response
      const response: SearchResponse = {
        success: true,
        results,
        query: query.trim(),
        searchType: 'hybrid',
        message: `Found ${results.length} relevant document(s) using hybrid search`,
        metadata: {
          searchService: this.serviceName,
          totalChunks: chunks.length,
          threshold,
          cached: false,
          searchPatterns: searchPatterns.patterns,
          hybridMethod: options.useRRF !== false ? 'RRF' : 'weighted',
        },
      };

      // Cache the result
      if (options.useCache) {
        const cacheKey = this.generateCacheKey({
          ...validatedParams,
          searchType: 'hybrid',
        } as ValidatedSearchParams & { searchType: string });
        this.cache.set(cacheKey, response);
      }

      console.log(
        `[${this.serviceName}] Found ${results.length} hybrid results (${query.length} chars)`
      );
      // NACH dem Cachen und auf einer Kopie: der Marker gilt für DIESEN Aufruf,
      // nicht für die Antwort. `this.cache.set` legt oben dasselbe Objekt ab —
      // ein späterer Cache-Treffer hat gar nicht rerankt und dürfte die Warnung
      // kein zweites Mal auslösen.
      if (rerankDegraded) {
        return { ...response, metadata: { ...response.metadata, rerankDegraded: true } };
      }
      return response;
    } catch (error) {
      const errorResponse: SearchResponse = this.errorHandler.handle(error as Error, {
        operation: 'hybrid_search',
        query: params.query,
        userId: params.userId,
        returnResponse: true,
      }) as SearchResponse;
      return errorResponse;
    }
  }

  /**
   * Generate query embedding with smart expansion support
   *
   * `options.queryVector` short-circuits this: a caller that already holds a
   * query embedding gets it used verbatim. The only caller doing that is the
   * embedding bake-off (`evals/retrieval/`), which measures a different
   * embedder against this exact pipeline — see the field's doc comment in
   * BaseSearchService/types.ts for why the seam sits here and not at the
   * call sites.
   *
   * @protected
   */
  async generateQueryEmbedding(query: string, options: SearchOptions = {}): Promise<number[]> {
    const provided = options.queryVector;
    if (Array.isArray(provided) && provided.length > 0) return provided;
    return await mistralEmbeddingService.generateQueryEmbedding(query);
  }

  /**
   * Find similar chunks in the database
   * @protected
   */
  async findSimilarChunks(params: SimilarChunkParams): Promise<TransformedChunk[]> {
    const { embedding, userId, filters, limit, threshold } = params;

    // Validate and secure the embedding
    const embeddingString = InputValidator.validateEmbedding(embedding);

    // Choose appropriate RPC function based on filters
    const rpcFunction = this.getRPCFunction(filters);
    this.buildRPCParams({
      embeddingString,
      ...(userId != null && { userId }),
      ...(filters != null && { filters }),
      limit,
      threshold,
    });

    console.log(`[${this.serviceName}] Calling ${rpcFunction} with threshold: ${threshold}`);

    // This base implementation throws an error
    throw new DatabaseError(
      'Base findSimilarChunks must be overridden by subclass',
      'NOT_IMPLEMENTED',
      {
        rpcFunction,
        operation: 'similarity_search',
      }
    );
  }

  /**
   * Group chunks by document and calculate rankings
   * @protected
   */
  async groupAndRankResults(
    chunks: TransformedChunk[],
    limit: number,
    query = ''
  ): Promise<DocumentResult[]> {
    const documentMap = new Map<string, DocumentData>();
    const normQuery = normalizeQuery(query);
    const isShortQuery = (query || '').trim().split(/\s+/).filter(Boolean).length <= 2;

    // Group chunks by document
    for (const chunk of chunks) {
      const docId = this.extractDocumentId(chunk);

      if (!documentMap.has(docId)) {
        documentMap.set(docId, {
          document_id: docId,
          title: this.extractDocumentTitle(chunk),
          filename: this.extractDocumentFilename(chunk),
          created_at: this.extractDocumentCreatedAt(chunk),
          published_at: this.extractPublishedAt(chunk),
          date_precision: this.extractPublishedAt(chunk) ? (chunk.date_precision ?? null) : null,
          source_url: chunk.url || undefined,
          source_id: chunk.source_id ?? null,
          content_type_label: chunk.content_type_label ?? null,
          source_name: chunk.source_name ?? null,
          chunks: [],
          maxSimilarity: 0,
          avgSimilarity: 0,
        });
      }

      const docData = documentMap.get(docId)!;
      if (!docData.source_url && chunk.url) {
        docData.source_url = chunk.url;
      }
      if (!docData.source_id && chunk.source_id) {
        docData.source_id = chunk.source_id;
      }
      docData.content_type_label ??= chunk.content_type_label ?? null;
      docData.source_name ??= chunk.source_name ?? null;
      if (!docData.published_at) {
        const pub = this.extractPublishedAt(chunk);
        if (pub) {
          docData.published_at = pub;
          // The precision belongs to this chunk's date, not to the first one's.
          docData.date_precision = chunk.date_precision ?? null;
        }
      }
      const chunkData = this.extractChunkData(chunk);

      // Lexical-aware adjustments per chunk
      const hasTerm = normQuery ? containsNormalized(chunkData.text, normQuery) : false;
      const isTOC = looksLikeTOC(chunkData.text);
      const inHeader = chunkData.content_type === 'heading';
      const adjusted =
        (chunkData.similarity || 0) +
        (hasTerm ? 0.12 : 0) +
        (hasTerm && inHeader ? 0.06 : 0) -
        (isTOC ? 0.08 : 0);

      chunkData.similarity_adjusted = adjusted;
      chunkData.has_term = hasTerm;
      chunkData.is_toc = isTOC;

      docData.chunks.push(chunkData);

      // Update max similarity
      if (chunkData.similarity > docData.maxSimilarity) {
        docData.maxSimilarity = chunkData.similarity;
      }
    }

    // Calculate enhanced scores and format results
    const results: (DocumentResult | null)[] = Array.from(documentMap.values()).map((doc) => {
      // For short queries without literal term match, use graduated filtering
      // (aligned with hybrid path: reject only low-scoring, penalize medium-scoring)
      let noTermMatchPenalty = 0;
      if (normQuery && isShortQuery && !doc.chunks.some((c) => c.has_term)) {
        if (doc.maxSimilarity < 0.55) {
          return null;
        }
        noTermMatchPenalty = doc.maxSimilarity >= 0.7 ? 0.05 : 0.12;
      }

      // Sort chunks by adjusted similarity
      doc.chunks.sort(
        (a, b) => (b.similarity_adjusted ?? b.similarity) - (a.similarity_adjusted ?? a.similarity)
      );

      // Calculate enhanced document score
      const enhancedScore = calculateEnhancedDocumentScore(doc.chunks);

      // Take top chunks per document
      const contentConfig = vectorConfig.get('content');
      const maxN = contentConfig.maxChunksPerDocument;
      let topChunks = doc.chunks.slice(0, maxN);

      // Ensure at least one keyword-hit chunk is present and first
      if (normQuery) {
        const idx = topChunks.findIndex((c) => c.has_term);
        if (idx === -1) {
          const firstHit = doc.chunks.find((c) => c.has_term);
          if (firstHit) {
            topChunks = [firstHit, ...topChunks].slice(0, maxN);
          }
        } else if (idx > 0) {
          const [hit] = topChunks.splice(idx, 1);
          topChunks.unshift(hit);
        }
      }

      // Create combined relevant text with paragraph deduplication
      // This removes duplicate paragraphs that appear due to 400-char chunk overlap
      const rawContent = topChunks
        .map((chunk) =>
          normQuery && chunk.has_term
            ? extractMatchedExcerpt(chunk.text, query, contentConfig.maxExcerptLength)
            : this.extractRelevantExcerpt(chunk.text)
        )
        .join('\n\n---\n\n');

      const relevantContent = deduplicateParagraphs(rawContent);

      return {
        document_id: doc.document_id,
        title: doc.title,
        filename: doc.filename,
        created_at: doc.created_at,
        published_at: doc.published_at ?? null,
        date_precision: doc.date_precision ?? null,
        source_url: doc.source_url,
        source_id: doc.source_id ?? null,
        content_type_label: doc.content_type_label ?? null,
        source_name: doc.source_name ?? null,
        relevant_content: relevantContent,
        similarity_score: enhancedScore.finalScore - noTermMatchPenalty,
        max_similarity: enhancedScore.maxSimilarity,
        avg_similarity: enhancedScore.avgSimilarity,
        position_score: enhancedScore.positionScore,
        diversity_bonus: enhancedScore.diversityBonus,
        quality_avg: typeof enhancedScore.qualityAvg === 'number' ? enhancedScore.qualityAvg : null,
        chunk_index: topChunks[0]?.chunk_index ?? null,
        top_chunks: topChunks.map((tc) => ({
          chunk_index: tc.chunk_index,
          similarity: tc.similarity_adjusted ?? tc.similarity,
          content_type: tc.content_type ?? null,
          page_number: tc.page_number ?? null,
          chunk_type: tc.chunk_type ?? null,
          quality_score: typeof tc.quality_score === 'number' ? tc.quality_score : null,
          has_term: !!tc.has_term,
          char_start: tc.char_start ?? null,
          char_end: tc.char_end ?? null,
          preview:
            normQuery && tc.has_term
              ? extractMatchedExcerpt(tc.text, query, contentConfig.maxExcerptLength)
              : this.extractRelevantExcerpt(tc.text),
          text: tc.text,
        })),
        chunk_count: doc.chunks.length,
        term_chunk_count: doc.chunks.filter((c) => c.has_term).length,
        relevance_info: this.buildRelevanceInfo(doc, enhancedScore),
      };
    });

    // Remove filtered docs, sort, and limit
    const filtered = results.filter((r): r is DocumentResult => r !== null);
    filtered.sort((a, b) => b.similarity_score - a.similarity_score);
    return filtered.slice(0, limit);
  }

  /**
   * Calculate dynamic similarity threshold
   * @protected
   */
  calculateDynamicThreshold(query: string): number {
    return calculateDynamicThreshold(query, this.defaultThreshold, this.serviceName);
  }

  /**
   * Extract relevant excerpt from text
   * @protected
   */
  extractRelevantExcerpt(text: string | null | undefined, maxLength: number | null = null): string {
    const contentConfig = vectorConfig.get('content');
    const actualMaxLength = maxLength || contentConfig.maxExcerptLength;

    if (!text || text.length <= actualMaxLength) {
      return text || '';
    }

    let end = trimToSentenceBoundary(text, actualMaxLength, 'end', 120);

    if (end > actualMaxLength * 1.3) {
      const truncated = text.substring(0, actualMaxLength);
      const lastPunctuation = Math.max(
        truncated.lastIndexOf('.'),
        truncated.lastIndexOf('?'),
        truncated.lastIndexOf('!')
      );

      if (lastPunctuation > actualMaxLength * 0.5) {
        return truncated.substring(0, lastPunctuation + 1);
      }

      end = actualMaxLength;
      while (end > 0 && !/\s/.test(text[end - 1])) {
        end--;
      }
      if (end < actualMaxLength * 0.8) {
        end = actualMaxLength;
      }
    }

    const snippet = text.substring(0, end).trim();
    return snippet + (needsTrailingEllipsis(text, end) ? '...' : '');
  }

  /**
   * Validate search parameters
   * @protected
   */
  validateSearchParams(params: SearchParams): ValidatedSearchParams {
    // Handle already-structured params (with userId, filters, options)
    if ('userId' in params && 'filters' in params && 'options' in params) {
      return params as ValidatedSearchParams;
    }

    // Convert flat params to SearchParamsInput format for InputValidator
    // Extract documentIds with proper typing
    const documentIds = params.filters?.documentIds as string[] | undefined;
    const groupId = (params.group_id || params.filters?.group_id) as string | undefined;

    const inputParams = {
      query: params.query,
      user_id: params.userId || '',
      limit: params.limit || params.options?.limit,
      threshold: params.options?.threshold,
      mode: params.mode as string | undefined,
      documentIds,
      group_id: groupId,
    };

    const validated = InputValidator.validateSearchParams(inputParams);

    // Transform to ValidatedSearchParams structure expected by BaseSearchService
    return {
      query: validated.query,
      userId: validated.user_id || null,
      filters: {
        documentIds: validated.documentIds,
        group_id: validated.group_id,
      },
      options: {
        limit: validated.limit,
        threshold: validated.threshold ?? this.defaultThreshold,
        useCache: true,
      },
    };
  }

  /**
   * Get RPC function name based on filters
   * @protected
   */
  getRPCFunction(_filters?: SearchFilters): string {
    return 'similarity_search_optimized';
  }

  /**
   * Build RPC parameters
   * @protected
   */
  buildRPCParams(params: {
    embeddingString: string;
    userId?: string | null;
    filters?: SearchFilters;
    limit: number;
    threshold: number;
  }): RPCParams {
    const { embeddingString, userId, limit, threshold } = params;

    return {
      query_embedding: embeddingString,
      user_id_filter: userId,
      similarity_threshold: threshold,
      match_count: limit,
    };
  }

  /**
   * Transform database chunks to consistent format
   * @protected
   */
  transformChunks(chunks: RawChunk[]): TransformedChunk[] {
    return chunks.map((chunk) => ({
      id: chunk.id,
      document_id: chunk.document_id,
      chunk_index: chunk.chunk_index,
      chunk_text: chunk.chunk_text,
      similarity: chunk.similarity,
      token_count: chunk.token_count,
      created_at: chunk.created_at,
      published_at: chunk.published_at ?? null,
      date_precision: chunk.date_precision ?? null,
      documents: {
        id: chunk.document_id,
        title: chunk.documents?.title || chunk.document_title,
        filename: chunk.documents?.filename || chunk.document_filename,
        created_at: chunk.documents?.created_at || chunk.document_created_at,
      },
    }));
  }

  /**
   * Extract document ID from chunk
   */
  extractDocumentId(chunk: TransformedChunk): string {
    return chunk.documents?.id || chunk.document_id;
  }

  /**
   * Extract document title from chunk
   */
  extractDocumentTitle(chunk: TransformedChunk): string | undefined {
    return chunk.documents?.title;
  }

  /**
   * Extract document filename from chunk
   */
  extractDocumentFilename(chunk: TransformedChunk): string | undefined {
    return chunk.documents?.filename;
  }

  /**
   * Extract document created_at from chunk
   */
  extractDocumentCreatedAt(chunk: TransformedChunk): string | undefined {
    return chunk.documents?.created_at;
  }

  /**
   * Extract the real publication date from a chunk (Qdrant `published_at`
   * payload, mapped by the search operations). Null for dateless sources.
   */
  extractPublishedAt(chunk: TransformedChunk): string | null {
    return chunk.published_at ?? null;
  }

  /**
   * Extract chunk data for processing
   */
  extractChunkData(chunk: TransformedChunk | RawChunk): ChunkData {
    const rawChunk = chunk as RawChunk;
    return {
      chunk_id: rawChunk.id,
      chunk_index: rawChunk.chunk_index,
      text: rawChunk.chunk_text,
      content_type: rawChunk.content_type ?? rawChunk.metadata?.content_type,
      page_number: rawChunk.page_number ?? rawChunk.metadata?.page_number,
      chunk_type: rawChunk.chunk_type ?? rawChunk.metadata?.chunk_type,
      char_start: rawChunk.char_start ?? null,
      char_end: rawChunk.char_end ?? null,
      similarity: rawChunk.similarity || 0,
      token_count: rawChunk.token_count,
    };
  }

  /**
   * Build relevance information string
   */
  buildRelevanceInfo(doc: DocumentData, enhancedScore: EnhancedScore): string {
    return `Found ${doc.chunks.length} relevant sections in "${doc.title}" (diversity: +${(enhancedScore.diversityBonus * 100).toFixed(1)}%)`;
  }

  /**
   * Find similar chunks using hybrid search
   * @protected
   */
  async findHybridChunks(params: HybridChunkParams): Promise<TransformedChunk[]> {
    const { embedding, userId, filters, limit, threshold } = params;

    // Perform vector search (default implementation)
    const vectorChunks = await this.findSimilarChunks({
      embedding,
      userId,
      filters,
      limit: Math.round(limit * 0.7),
      threshold,
    });

    return vectorChunks.map((chunk) => ({
      ...chunk,
      searchMethod: 'vector',
      originalVectorScore: chunk.similarity,
      originalTextScore: null,
    }));
  }

  /**
   * Group and rank hybrid search results
   * @protected
   */

  /**
   * Cross-Encoder auf die CHUNKS — vor der Gruppierung.
   *
   * Danach gibt es nichts mehr zu reranken: die Gruppierung verschmilzt alle
   * Chunks eines Dokuments zu EINEM Treffer, und `rerankPipeline` überspringt
   * bei zwei oder weniger Items. Ein Turn mit einem angehängten PDF hat genau
   * ein Item — deshalb hat der Loop-Pfad nie einen Cross-Encoder gesehen,
   * obwohl `rerankPipeline` seit Langem im Haus ist.
   *
   * Was hier bewertet wird, entscheidet, welche Chunks `slice(0, maxN)`
   * überleben und in welcher Reihenfolge sie im Treffer stehen — und weil der
   * Registry-Deckel den Schwanz abschneidet, ist die Reihenfolge die Auswahl.
   * Live am 24.08.2026: 16 Chunks, die Frage nach den Löschfristen, und die
   * Tabelle mit den acht Zeilen landete nicht vorn.
   *
   * Bewusst NICHT auf dem gruppierten Treffer: `rerankNode` schneidet
   * Kandidaten auf `RERANK_EXCERPT_CHARS` (1200), ein 15 000 Zeichen langer
   * Dokument-Treffer würde also wieder nach seinem Kopf beurteilt. Genau das
   * hat `firstRelevantOffset` in #2289 widerlegt (3219/9966/8673).
   *
   * Rückfall ist überall das heutige Verhalten: `null` heisst „nach Kosinus
   * sortieren wie bisher". `rerankPipeline` wirft nicht — bei Rerank-Ausfall
   * kommt die Eingabereihenfolge zurück, und die Kosinus-Reihenfolge ist genau
   * das.
   */
  protected async scoreChunksByCrossEncoder(
    chunks: TransformedChunk[],
    query: string
  ): Promise<{ scores: Map<number, number> | null; failed: boolean }> {
    if (!query.trim() || chunks.length <= CHUNK_RERANK_MIN_POOL) {
      // Nicht bestellt bzw. zu wenig Material — kein Ausfall.
      return { scores: null, failed: false };
    }

    // Grösser als der Pool ist keine Option: was nicht bewertet wird, müsste im
    // selben Sortierschritt gegen bewertete Chunks antreten, und die zwei
    // Skalen sind nicht vergleichbar. Über der Decke bleibt es deshalb bei der
    // Vorauswahl nach Kosinus — dieselbe, die heute schon bei 10 zuschlägt,
    // nur drei Mal so weit.
    const pool = chunks
      .map((chunk, index) => ({
        index,
        data: this.extractChunkData(chunk),
        // Der Dokumenttitel, nicht der des Chunks — den gibt es nicht. Bei
        // einem einzelnen Anhang ist er für alle gleich und trägt nichts bei;
        // bei mehreren gibt er dem Encoder, aus welcher Datei die Stelle kommt.
        title: this.extractDocumentTitle(chunk),
      }))
      .sort((a, b) => (b.data.similarity || 0) - (a.data.similarity || 0))
      .slice(0, CHUNK_RERANK_POOL_MAX);

    const { rankedIndices, scores, failed } = await rerankPipeline({
      query,
      items: pool.map((entry) => ({
        title: entry.title ?? '',
        // Ungekürzt: ein Chunk ist ~1400 Zeichen, der Encoder sieht ihn ganz.
        content: entry.data.text ?? '',
        relevance: entry.data.similarity ?? undefined,
      })),
      // Bewerten, nicht auswählen: die Auswahl trifft danach `maxChunksPerDocument`
      // je Dokument. Ein `outputLimit` hier würde quer über alle Dokumente
      // schneiden und bei mehreren Anhängen eines ganz verschwinden lassen.
      inputLimit: pool.length,
      outputLimit: pool.length,
      minRelevance: 0,
      applyDiversity: false,
    });

    // Eine leere Rangfolge ist so gut wie ein Fehlschlag: bewertet wurde nichts.
    if (failed || rankedIndices.length === 0) return { scores: null, failed: true };

    const byChunkIndex = new Map<number, number>();
    for (const [poolIndex, entry] of pool.entries()) {
      const score = scores.get(poolIndex);
      if (score != null) byChunkIndex.set(entry.index, score);
    }
    return { scores: byChunkIndex.size > 0 ? byChunkIndex : null, failed: false };
  }

  async groupAndRankHybridResults(
    chunks: TransformedChunk[],
    limit: number,
    query = '',
    options: MMROptions = {}
  ): Promise<DocumentResult[]> {
    const documentMap = new Map<string, DocumentData>();
    const normQuery = normalizeQuery(query);
    const isShortQuery = (query || '').trim().split(/\s+/).filter(Boolean).length <= 2;
    const queryCoverageTerms = coverageTerms(query);
    // Fachbegriffe der Frage (#5341). Ein langer Fragesatz steht in keinem
    // Abschnitt wörtlich, `has_term` bliebe dort immer falsch — die Begriffe
    // lösen nur die Regel „ein Treffer-Abschnitt steht in den Top-Chunks seines
    // Dokuments" aus, nicht den Score-Aufschlag von `has_term`.
    const lexicalTerms = (options.lexicalTerms ?? []).filter((t) => normalizeQuery(t));
    const termsByChunk = new Map<object, string[]>();
    const chunksByTerm = new Map<string, number>();

    // Opt-in, weil `groupAndRankHybridResults` von Anhängen, Notebooks,
    // Grundsatz- und LV-Sammlungen gemeinsam benutzt wird. Notebook und
    // Recherche reranken danach ohnehin auf Dokumentebene; der Anhang-Pfad ist
    // der einzige, bei dem das nichts bringt, weil dort nur EIN Dokument steht.
    const rerankOutcome = options.rerankChunks
      ? await this.scoreChunksByCrossEncoder(chunks, query)
      : null;
    const rerankScores = rerankOutcome?.scores ?? null;
    // Nach oben gemeldet, nicht behandelt: `null` sortiert weiter wie bisher.
    if (rerankOutcome?.failed) options.onRerankDegraded?.();

    // Group chunks by document with hybrid metadata
    for (const [poolIndex, chunk] of chunks.entries()) {
      const docId = this.extractDocumentId(chunk);

      if (!documentMap.has(docId)) {
        documentMap.set(docId, {
          document_id: docId,
          title: this.extractDocumentTitle(chunk),
          filename: this.extractDocumentFilename(chunk),
          created_at: this.extractDocumentCreatedAt(chunk),
          published_at: this.extractPublishedAt(chunk),
          date_precision: this.extractPublishedAt(chunk) ? (chunk.date_precision ?? null) : null,
          source_url: chunk.url || undefined,
          source_id: chunk.source_id ?? null,
          content_type_label: chunk.content_type_label ?? null,
          source_name: chunk.source_name ?? null,
          chunks: [],
          maxSimilarity: 0,
          avgSimilarity: 0,
          hybridMetadata: {
            hasVectorMatch: false,
            hasTextMatch: false,
            searchMethods: new Set<string>(),
            vectorScores: [],
            textScores: [],
            denseJoinScores: [],
          },
        });
      }

      const docData = documentMap.get(docId)!;
      if (!docData.source_url && chunk.url) {
        docData.source_url = chunk.url;
      }
      if (!docData.source_id && chunk.source_id) {
        docData.source_id = chunk.source_id;
      }
      docData.content_type_label ??= chunk.content_type_label ?? null;
      docData.source_name ??= chunk.source_name ?? null;
      const chunkData = this.extractChunkData(chunk);

      // Lexical-aware adjustments
      const hasTerm = normQuery ? containsNormalized(chunkData.text, normQuery) : false;
      const matchedTerms = hasTerm
        ? []
        : lexicalTerms.filter((t) => containsNormalized(chunkData.text, normalizeQuery(t)));
      if (matchedTerms.length > 0) termsByChunk.set(chunkData, matchedTerms);
      for (const t of matchedTerms) chunksByTerm.set(t, (chunksByTerm.get(t) ?? 0) + 1);
      const isTOC = looksLikeTOC(chunkData.text);
      const inHeader = chunkData.content_type === 'heading';
      // Der Cross-Encoder ersetzt die Basis, nicht die Zuschläge: er urteilt
      // besser über Relevanz, weiss aber nichts über Inhaltsverzeichnisse. Die
      // Begriffs-Boni bleiben als Gleichstand-Entscheider stehen — sie sind
      // gegen die Blindheit des Bi-Encoders für exakte Treffer gebaut und
      // damit teilweise redundant, aber 0,12 kippt keine echte Rangfolge.
      const base = rerankScores?.get(poolIndex) ?? chunkData.similarity ?? 0;
      const adjusted =
        base + (hasTerm ? 0.12 : 0) + (hasTerm && inHeader ? 0.06 : 0) - (isTOC ? 0.08 : 0);

      chunkData.similarity_adjusted = adjusted;
      chunkData.has_term = hasTerm;
      chunkData.is_toc = isTOC;
      chunkData.searchMethod =
        (chunk as TransformedChunk & { searchMethod?: string }).searchMethod || 'unknown';
      chunkData.originalVectorScore =
        (chunk as TransformedChunk & { originalVectorScore?: number }).originalVectorScore ?? null;
      chunkData.originalTextScore =
        (chunk as TransformedChunk & { originalTextScore?: number }).originalTextScore ?? null;
      // #3166 Fix-Runde 1: NUR aus dem server-seitigen Score-Join, siehe
      // `ChunkData.denseSimilarityScore`. Nicht mit `originalVectorScore`
      // verwechseln — das trägt auf JEDEM Pfad einen echten Kosinus.
      chunkData.denseSimilarityScore = chunk.denseSimilarityScore ?? null;

      docData.chunks.push(chunkData);

      if (chunkData.similarity > docData.maxSimilarity) {
        docData.maxSimilarity = chunkData.similarity;
      }

      // Update hybrid metadata
      if (docData.hybridMetadata) {
        docData.hybridMetadata.searchMethods.add(chunkData.searchMethod);
        if (chunkData.originalVectorScore !== null) {
          docData.hybridMetadata.hasVectorMatch = true;
          docData.hybridMetadata.vectorScores.push(chunkData.originalVectorScore);
        }
        if (chunkData.originalTextScore !== null) {
          docData.hybridMetadata.hasTextMatch = true;
          docData.hybridMetadata.textScores.push(chunkData.originalTextScore);
        }
        if (chunkData.denseSimilarityScore != null) {
          docData.hybridMetadata.denseJoinScores.push(chunkData.denseSimilarityScore);
        }
      }
    }

    // Ein Begriff, der in jedem dritten Abschnitt steht, zeichnet keinen aus:
    // die KI nennt mitunter Gattungswörter („Beschlüsse", „Partei"), und deren
    // erster Treffer wäre sonst die beste Stelle eines Dokuments.
    const lexicalHits = new Map<object, string>();
    for (const [chunk, terms] of termsByChunk) {
      const rare = terms.find(
        (t) => (chunksByTerm.get(t) ?? 0) <= chunks.length * LEXICAL_TERM_MAX_POOL_SHARE
      );
      if (rare) lexicalHits.set(chunk, rare);
    }

    // Calculate enhanced scores and format results
    const results: (DocumentResult | null)[] = Array.from(documentMap.values()).map((doc) => {
      // Graduated filtering for short queries
      let noTermMatchPenalty = 0;
      if (normQuery && isShortQuery && !doc.chunks.some((c) => c.has_term)) {
        if (doc.maxSimilarity < 0.55) {
          return null;
        }
        noTermMatchPenalty = doc.maxSimilarity >= 0.7 ? 0.05 : 0.12;
      }

      // Document scores saturate: the aggregation caps at 1.0 and several
      // documents reach it, after which their order is whatever the map
      // happened to yield. Measured on "Nationalpark", four documents shared
      // 1.000 and the one actually titled "Nationalpark Berchtesgaden" landed
      // fourth. A title carrying the search term is the natural tie-breaker,
      // so everything else gives up a sliver. Small enough that it only ever
      // decides a near-tie, and only for short queries — in a sentence-long
      // question the words in a title say much less.
      const titleTieBreak =
        normQuery && isShortQuery && !containsNormalized(doc.title || '', normQuery)
          ? NO_TITLE_MATCH_TIE_BREAK
          : 0;

      doc.chunks.sort(
        (a, b) => (b.similarity_adjusted ?? b.similarity) - (a.similarity_adjusted ?? a.similarity)
      );

      const enhancedScore = calculateHybridDocumentScore(
        doc.chunks,
        doc.hybridMetadata || {
          hasVectorMatch: false,
          hasTextMatch: false,
          searchMethods: new Set<string>(),
          vectorScores: [],
          textScores: [],
          denseJoinScores: [],
        }
      );

      const contentConfig = vectorConfig.get('content');
      const maxN = contentConfig.maxChunksPerDocument;
      let topChunks = doc.chunks.slice(0, maxN);

      if (normQuery || lexicalTerms.length > 0) {
        const isHit = (c: (typeof doc.chunks)[number]) => !!c.has_term || lexicalHits.has(c);
        const idx = topChunks.findIndex(isHit);
        if (idx === -1) {
          const firstHit = doc.chunks.find(isHit);
          if (firstHit) topChunks = [firstHit, ...topChunks].slice(0, maxN);
        } else if (idx > 0) {
          const [hit] = topChunks.splice(idx, 1);
          topChunks.unshift(hit);
        }
      }

      // Create combined relevant text with paragraph deduplication
      // This removes duplicate paragraphs that appear due to 400-char chunk overlap
      const rawContent = topChunks
        .map((chunk) =>
          normQuery && chunk.has_term
            ? extractMatchedExcerpt(chunk.text, query, contentConfig.maxExcerptLength)
            : lexicalHits.has(chunk)
              ? extractMatchedExcerpt(
                  chunk.text,
                  lexicalHits.get(chunk)!,
                  contentConfig.maxExcerptLength
                )
              : this.extractRelevantExcerpt(chunk.text)
        )
        .join('\n\n---\n\n');

      const relevantContent = deduplicateParagraphs(rawContent);

      const searchMethods = Array.from(doc.hybridMetadata?.searchMethods || []);
      const hybridInfo = this.buildHybridRelevanceInfo(doc, enhancedScore, searchMethods);

      return {
        document_id: doc.document_id,
        title: doc.title,
        filename: doc.filename,
        created_at: doc.created_at,
        published_at: doc.published_at ?? null,
        date_precision: doc.date_precision ?? null,
        source_url: doc.source_url,
        source_id: doc.source_id ?? null,
        content_type_label: doc.content_type_label ?? null,
        source_name: doc.source_name ?? null,
        relevant_content: relevantContent,
        similarity_score: Math.max(
          0,
          enhancedScore.finalScore - noTermMatchPenalty - titleTieBreak
        ),
        // #3166 Fix-Runde 1: `denseJoinScores`, nicht `vectorScores` — die
        // beiden Arrays sehen ähnlich aus, aber `vectorScores` füllt sich auf
        // JEDEM Pfad (Alt-Fusion trägt einen echten Kosinus pro Chunk), nur
        // `denseJoinScores` bleibt auf dem Alt-Pfad leer. Siehe
        // `HybridMetadata.denseJoinScores` und `DocumentResult.dense_similarity_score`.
        dense_similarity_score:
          doc.hybridMetadata && doc.hybridMetadata.denseJoinScores.length > 0
            ? Math.max(...doc.hybridMetadata.denseJoinScores)
            : null,
        max_similarity: enhancedScore.maxSimilarity,
        avg_similarity: enhancedScore.avgSimilarity,
        position_score: enhancedScore.positionScore,
        diversity_bonus: enhancedScore.diversityBonus,
        hybrid_bonus: enhancedScore.hybridBonus || 0,
        quality_avg: typeof enhancedScore.qualityAvg === 'number' ? enhancedScore.qualityAvg : null,
        chunk_index: topChunks[0]?.chunk_index ?? null,
        top_chunks: topChunks.map((tc) => ({
          chunk_index: tc.chunk_index,
          similarity: tc.similarity_adjusted ?? tc.similarity,
          content_type: tc.content_type ?? null,
          page_number: tc.page_number ?? null,
          chunk_type: tc.chunk_type ?? null,
          quality_score: typeof tc.quality_score === 'number' ? tc.quality_score : null,
          has_term: !!tc.has_term,
          char_start: tc.char_start ?? null,
          char_end: tc.char_end ?? null,
          preview:
            normQuery && tc.has_term
              ? extractMatchedExcerpt(tc.text, query, contentConfig.maxExcerptLength)
              : lexicalHits.has(tc)
                ? extractMatchedExcerpt(
                    tc.text,
                    lexicalHits.get(tc)!,
                    contentConfig.maxExcerptLength
                  )
                : this.extractRelevantExcerpt(tc.text),
          text: tc.text,
        })),
        chunk_count: doc.chunks.length,
        // Über alle Chunks im Pool, nicht über `topChunks` — die schneiden bei
        // `maxChunksPerDocument` ab und würden bei 10 stehen bleiben.
        term_chunk_count: doc.chunks.filter((c) => c.has_term).length,
        matched_query_terms: matchedQueryTerms(
          [doc.title ?? '', ...doc.chunks.map((c) => c.text)],
          queryCoverageTerms
        ),
        search_methods: searchMethods,
        hybrid_metadata: {
          hasVectorMatch: doc.hybridMetadata?.hasVectorMatch || false,
          hasTextMatch: doc.hybridMetadata?.hasTextMatch || false,
          avgVectorScore:
            doc.hybridMetadata && doc.hybridMetadata.vectorScores.length > 0
              ? doc.hybridMetadata.vectorScores.reduce((a, b) => a + b, 0) /
                doc.hybridMetadata.vectorScores.length
              : null,
          avgTextScore:
            doc.hybridMetadata && doc.hybridMetadata.textScores.length > 0
              ? doc.hybridMetadata.textScores.reduce((a, b) => a + b, 0) /
                doc.hybridMetadata.textScores.length
              : null,
        },
        relevance_info: hybridInfo,
      };
    });

    const filtered = results.filter((r): r is DocumentResult => r !== null);
    filtered.sort((a, b) => b.similarity_score - a.similarity_score);

    // Apply MMR if requested
    if (options.applyMMR) {
      return applyMMRSelection(filtered, limit, options.mmrLambda ?? 0.7);
    }

    return filtered.slice(0, limit);
  }

  /**
   * Build hybrid search relevance information
   * @protected
   */
  buildHybridRelevanceInfo(
    doc: DocumentData,
    enhancedScore: EnhancedScore,
    searchMethods: string[]
  ): string {
    const methods = searchMethods.join(', ');
    let info = `Found via ${methods} search in "${doc.title}"`;

    if (enhancedScore.hybridBonus && enhancedScore.hybridBonus > 0) {
      info += ` (semantic + text match bonus: +${(enhancedScore.hybridBonus * 100).toFixed(1)}%)`;
    }

    info += ` (diversity: +${(enhancedScore.diversityBonus * 100).toFixed(1)}%)`;

    return info;
  }

  /**
   * Get search type identifier
   * @protected
   */
  getSearchType(): string {
    return 'vector';
  }

  /**
   * Handle empty search results
   * @protected
   */
  handleEmptyResults(
    query: string,
    options: SearchOptions,
    _userId: string | null = null
  ): SearchResponse {
    return {
      success: true,
      results: [],
      query: query.trim(),
      searchType: this.getSearchType(),
      message: 'No relevant documents found',
    };
  }

  /**
   * Create error response
   * @protected
   */
  createErrorResponse(error: Error, query = ''): SearchResponse {
    if (error instanceof ValidationError) {
      const safeError = InputValidator.createSafeErrorResponse(error);
      return {
        success: false,
        error: safeError.error,
        message: safeError.message,
        code: safeError.code,
        results: [],
        query: query.trim(),
        searchType: 'error',
      };
    }

    if (error instanceof SearchError) {
      return {
        success: false,
        error: toUserFacingMessage(error),
        code: (error as SearchError & { code?: string }).code,
        results: [],
        query: query.trim(),
        searchType: 'error',
        message: toUserFacingMessage(error),
      };
    }

    return {
      success: false,
      error: 'Search failed',
      message: 'An unexpected error occurred during search',
      results: [],
      query: query.trim(),
      searchType: 'error',
    };
  }

  /**
   * Generate cache key for search parameters
   * @protected
   */
  generateCacheKey(
    params: ValidatedSearchParams | (ValidatedSearchParams & { searchType?: string })
  ): string {
    const keyData = {
      query: params.query,
      userId: params.userId,
      filters: params.filters,
      limit: params.options?.limit,
      threshold: params.options?.threshold,
      searchType: (params as { searchType?: string }).searchType,
      // Ohne dies teilten ein reranktes und ein unrerranktes Ergebnis denselben
      // Eintrag: `limit`/`threshold`/`filters` sind für beide identisch, nur
      // die Rangfolge unterscheidet sich.
      rerankChunks: params.options?.rerankChunks === true,
      // Ein vorgegebener BM25-Anfragevektor ändert die Treffer bei gleicher Anfrage.
      sparseQueryVector: params.options?.sparseQueryVector ?? null,
      // Fachbegriffe ersetzen die Wortsuche (#5341) — dieselbe Frage mit und
      // ohne sie liefert andere Treffer.
      lexicalTerms: params.options?.lexicalTerms ?? null,
    };

    return `${this.serviceName}:${this.simpleHash(JSON.stringify(keyData))}`;
  }

  /**
   * Simple hash function for cache keys
   * Uses centralized hashUtils for consistency
   * @protected
   */
  simpleHash(str: string): string {
    return hashString(str);
  }

  /**
   * Get cache statistics
   */
  getCacheStats() {
    return this.cache.getStats();
  }

  /**
   * Clear cache
   */
  clearCache(): void {
    this.cache.clear();
  }

  // ========== STATIC UTILITY METHODS ==========

  /**
   * Group chunks by document and calculate enhanced rankings
   * @static
   */
  static groupByDocument(
    chunks: RawChunk[],
    limit = 10,
    options: MMROptions = {}
  ): DocumentResult[] {
    const documentMap = new Map<string, DocumentData>();

    for (const chunk of chunks) {
      const docId = chunk.documents?.id || chunk.document_id;

      if (!documentMap.has(docId)) {
        documentMap.set(docId, {
          document_id: docId,
          title: chunk.documents?.title || chunk.document_title || 'Untitled',
          filename: chunk.documents?.filename || chunk.document_filename || '',
          created_at: chunk.documents?.created_at || chunk.document_created_at,
          published_at: chunk.published_at ?? null,
          date_precision: chunk.date_precision ?? null,
          source_url: chunk.url || undefined,
          chunks: [],
          maxSimilarity: 0,
          avgSimilarity: 0,
          totalScore: 0,
        });
      }

      const doc = documentMap.get(docId)!;
      if (!doc.source_url && chunk.url) {
        doc.source_url = chunk.url;
      }
      const chunkData: ChunkData = {
        chunk_id: chunk.id,
        chunk_index: chunk.chunk_index,
        text: chunk.chunk_text,
        content_type: chunk.content_type ?? chunk.metadata?.content_type,
        page_number: chunk.page_number ?? chunk.metadata?.page_number,
        chunk_type: chunk.chunk_type ?? chunk.metadata?.chunk_type,
        similarity:
          (chunk as RawChunk & { similarity_adjusted?: number }).similarity_adjusted ??
          chunk.similarity ??
          0,
        token_count: chunk.token_count,
      };

      doc.chunks.push(chunkData);
      doc.maxSimilarity = Math.max(doc.maxSimilarity, chunkData.similarity);
      doc.totalScore = (doc.totalScore || 0) + chunkData.similarity;
    }

    const results: DocumentResult[] = Array.from(documentMap.values()).map((doc) => {
      doc.chunks.sort((a, b) => b.similarity - a.similarity);

      const enhancedScore = calculateStaticDocumentScore(doc.chunks);
      const topChunks = doc.chunks.slice(0, 3);

      // Apply paragraph deduplication to remove overlap duplicates
      const rawContent = topChunks
        .map((chunk) => BaseSearchService.extractExcerpt(chunk.text, 300))
        .join('\n\n---\n\n');
      const relevantContent = deduplicateParagraphs(rawContent);

      return {
        document_id: doc.document_id,
        title: doc.title,
        filename: doc.filename,
        created_at: doc.created_at,
        published_at: doc.published_at ?? null,
        date_precision: doc.date_precision ?? null,
        source_url: doc.source_url,
        relevant_content: relevantContent,
        similarity_score: enhancedScore.finalScore,
        max_similarity: enhancedScore.maxSimilarity,
        avg_similarity: enhancedScore.avgSimilarity,
        chunk_index: topChunks[0]?.chunk_index ?? null,
        top_chunks: topChunks.map((tc) => ({
          chunk_index: tc.chunk_index,
          similarity: tc.similarity_adjusted ?? tc.similarity,
          content_type: tc.content_type ?? null,
          page_number: tc.page_number ?? null,
          chunk_type: tc.chunk_type ?? null,
          quality_score: typeof tc.quality_score === 'number' ? tc.quality_score : null,
          preview: BaseSearchService.extractExcerpt(tc.text, 300),
          text: tc.text,
        })),
        chunk_count: doc.chunks.length,
        // Dieser Pfad bewertet nicht lexikalisch, es gibt also kein `has_term`.
        term_chunk_count: 0,
        relevance_info: `Found ${doc.chunks.length} relevant sections in "${doc.title}"`,
      };
    });

    results.sort((a, b) => b.similarity_score - a.similarity_score);

    if (options.applyMMR) {
      return applyMMRSelection(results, limit, options.mmrLambda ?? 0.7);
    }

    return results.slice(0, limit);
  }

  /**
   * Calculate enhanced document score
   * @static
   */
  static calculateDocumentScore(chunks: ChunkData[]): EnhancedScore {
    return calculateStaticDocumentScore(chunks);
  }

  /**
   * Calculate dynamic similarity threshold
   * @static
   */
  static calculateThreshold(query: string, baseThreshold = 0.3): number {
    return calculateStaticThreshold(query, baseThreshold);
  }

  /**
   * Extract relevant excerpt with smart truncation
   * @static
   */
  static extractExcerpt(text: string | null | undefined, maxLength = 300): string {
    if (!text || text.length <= maxLength) {
      return text || '';
    }

    const truncated = text.substring(0, maxLength);
    const lastPunctuation = Math.max(
      truncated.lastIndexOf('.'),
      truncated.lastIndexOf('?'),
      truncated.lastIndexOf('!')
    );

    if (lastPunctuation > maxLength * 0.7) {
      return truncated.substring(0, lastPunctuation + 1);
    }

    return truncated + '...';
  }

  /**
   * Format search results with consistent structure
   * @static
   */
  static formatResults(chunks: RawChunk[], limit = 10, searchType = 'vector'): SearchResponse {
    if (!chunks || chunks.length === 0) {
      return {
        success: true,
        results: [],
        query: '',
        searchType,
        message: 'No relevant documents found',
      };
    }

    const documents = BaseSearchService.groupByDocument(chunks, limit);

    return {
      success: true,
      results: documents,
      query: '',
      searchType,
      message: `Found ${documents.length} relevant document(s)`,
      metadata: {
        totalChunks: chunks.length,
        processedDocuments: documents.length,
      },
    };
  }

  // ========== TEMPLATE METHODS ==========

  /**
   * Template method for search operations
   */
  async search(params: SearchParams): Promise<SearchResponse> {
    try {
      const validated = this.validate(params);
      const results = await this.doSearch(validated);
      return this.format(results, validated);
    } catch (error) {
      console.error(`[${this.serviceName}] Search error:`, error);
      return this.createErrorResponse(error as Error, params.query);
    }
  }

  /**
   * Abstract method - must be implemented by subclasses
   */
  async doSearch(_params: ValidatedSearchParams): Promise<RawChunk[]> {
    throw new Error(`${this.serviceName} must implement doSearch() method`);
  }

  /**
   * Validate search parameters
   */
  validate(params: SearchParams): ValidatedSearchParams {
    return this.validateSearchParams(params);
  }

  /**
   * Format search results
   */
  format(results: RawChunk[], params: ValidatedSearchParams): SearchResponse {
    return BaseSearchService.formatResults(results, params.options.limit, this.getSearchType());
  }
}
