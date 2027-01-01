/**
 * Type definitions for ChunkQualityService
 * German-optimized quality scoring for text chunks
 */

/**
 * Metadata associated with a text chunk
 */
export interface ChunkMetadata {
  /** Content type of the chunk (heading, paragraph, list, etc.) */
  contentType?: string | undefined;
  /** Additional metadata fields */
  [key: string]: unknown;
}
