/**
 * DocumentSearchService Module Exports
 *
 * Barrel export file for DocumentSearchService module.
 * Provides clean API surface for external consumers.
 */

// Main service class and factory
export { DocumentSearchService, getQdrantDocumentService } from './DocumentSearchService.js';

// Re-export all type definitions
export type {
  QdrantFilter,
  DocumentSearchFilters,
  DocumentSearchOptions,
  DocumentSearchParams,
  HybridConfig,
  ChunkWithMetadata,
  VectorMetadata,
  VectorStoreResult,
  QdrantPoint,
  SearchUserDocumentsOptions,
  UserDocumentSearchResult,
  DeleteResult,
  UserVectorStats,
  DocumentFullTextResult,
  BulkDocumentData,
  BulkDocumentError,
  BulkDocumentResult,
  FirstChunksResult,
  BundestagSearchOptions,
  BundestagChunk,
  BundestagResultGroup,
  BundestagSearchResult,
  DocumentRawChunk,
  DocumentChunkData,
  DocumentTransformedChunk,
  DocumentEnhancedScore,
  FindSimilarChunksParams,
  FindHybridChunksParams,
  QdrantResultPayload,
  QdrantSearchResult,
  QdrantDocument,
  SearchParams,
  SearchResponse,
  ChunkData,
  TransformedChunk,
  EnhancedScore,
  HybridMetadata,
  HybridOptions,
  DocumentResult,
} from './types.js';

// Export operation modules (if needed externally)
export * as vectorOperations from './vectorOperations.js';
export * as documentRetrieval from './documentRetrieval.js';
export * as searchOperations from './searchOperations.js';
export * as scoring from './scoring.js';

// Default export
export { DocumentSearchService as default } from './DocumentSearchService.js';
