/**
 * Document Services Module Exports
 *
 * Barrel export file for all document-related services.
 * Provides unified API surface for external consumers.
 */

// DocumentSearchService - Vector and hybrid search
export { DocumentSearchService, getQdrantDocumentService } from './DocumentSearchService/index.js';

// DocumentContentService - Content operations
export {
  DocumentContentService,
  getDocumentContentService,
} from './DocumentContentService/index.js';

// DocumentProcessingService - Processing and extraction
export {
  DocumentProcessingService,
  getDocumentProcessingService,
} from './DocumentProcessingService/index.js';

// PostgresDocumentService - Database operations
export {
  PostgresDocumentService,
  getPostgresDocumentService,
} from './PostgresDocumentService/index.js';

// Embedding input enrichment
export { buildEmbeddingText, buildEmbeddingTextsForChunks } from './embeddingText.js';

// Strukturfelder für das Qdrant-Payload
export { structurePayload } from './structurePayload.js';
export type { ChunkStructurePayload } from './structurePayload.js';

// Einbettungs-Herkunft für das Qdrant-Payload
export { embeddingPayload } from './embeddingProvenance.js';
export type { EmbeddingProvenancePayload } from './embeddingProvenance.js';

// Zeichen-Offsets im Quelldokument für das Qdrant-Payload
export { offsetPayload } from './offsetPayload.js';
export type { ChunkOffsetPayload } from './offsetPayload.js';
export { pagePayload } from './pagePayload.js';

// TextChunker - Text segmentation utilities
export {
  smartChunkDocument,
  hierarchicalChunkDocument,
  estimateTokens,
} from './TextChunker/index.js';

// Re-export types from all submodules
// Note: Using explicit exports to avoid naming conflicts between modules

// DocumentSearchService types
export type {
  DocumentSearchOptions,
  DocumentSearchParams,
  VectorStoreResult,
  DeleteResult as SearchDeleteResult,
  ChunkWithMetadata,
  VectorMetadata,
} from './DocumentSearchService/types.js';

// DocumentContentService types
export type * from './DocumentContentService/types.js';

// DocumentProcessingService types (ChunkingOptions defined here - primary source)
export type {
  ChunkingOptions,
  ProcessingResult,
  ChunkAndEmbedResult,
} from './DocumentProcessingService/types.js';

// PostgresDocumentService types
export type {
  DocumentRecord,
  DocumentMetadata,
  DocumentUpdateData,
  UserTextDocument,
  DocumentStats,
  DeleteResult as PostgresDeleteResult,
} from './PostgresDocumentService/types.js';

// TextChunker types (ChunkingOptions also defined here but we use ProcessingService's version)
export type {
  Chunk,
  ChunkMetadata,
  ChunkingOptions as TextChunkerChunkingOptions, // Renamed to avoid conflict
} from './TextChunker/types.js';
