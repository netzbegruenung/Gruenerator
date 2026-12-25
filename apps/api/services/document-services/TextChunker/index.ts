/**
 * TextChunker Module Exports
 *
 * Barrel export file for TextChunker module.
 * Provides clean API surface for external consumers.
 */

// Main chunking functions
export { smartChunkDocument } from './TextChunker.js';

// Structure-aware chunking
export { hierarchicalChunkDocument } from './structureAwareChunking.js';

// Sentence segmentation
export {
  sentenceSegments,
  findPageMarkers,
  createSentenceOverlap,
  resolvePageNumberForOffset,
} from './sentenceSegmentation.js';

// Post-processing utilities
export { sentenceRepack, enrichChunkWithMetadata } from './chunkPostProcessing.js';

// Page marker processing
export { splitTextByPageMarkers, buildPageRangesFromRaw } from './pageMarkerProcessing.js';

// Validation and estimation
export { estimateTokens } from './validation.js';

// German language rules
export { GERMAN_ABBREVIATIONS } from './germanLanguageRules.js';

// Re-export all type definitions
export type {
  Chunk,
  ChunkMetadata,
  ChunkingOptions,
  ParagraphChunkerOptions,
  SentenceSegment,
  PageMarker,
  PageRange,
  PageWithText,
  ChunkContext,
  SentenceOverlap,
  MarkdownMetadata,
} from './types.js';
