/**
 * TypeScript interfaces for QdrantService
 * Provides type definitions for Qdrant vector database operations
 */

// =============================================================================
// Configuration Types
// =============================================================================

/**
 * All available collection names in the Qdrant service
 */
export interface CollectionNames {
  documents: string;
  grundsatz_documents: string;
  oesterreich_gruene_documents: string;
  user_knowledge: string;
  content_examples: string;
  social_media_examples: string;
  user_texts: string;
  notebook_collections: string;
  notebook_collection_documents: string;
  notebook_public_access: string;
  oparl_papers: string;
  kommunalwiki_documents: string;
  bundestag_content: string;
  gruene_de_documents: string;
  gruene_at_documents: string;
  landesverbaende_documents: string;
  abgeordnetenwatch_documents: string;
}

/**
 * Valid collection name keys
 */
export type CollectionKey = keyof CollectionNames;

// =============================================================================
// Indexing Types
// =============================================================================

/**
 * Result from indexing operations
 */
export interface IndexResult {
  /** Whether indexing was successful */
  success: boolean;
  /** Number of chunks indexed */
  chunks: number;
}

/**
 * Chunk data for indexing
 */
export interface ChunkData {
  /** Chunk text content */
  text?: string | undefined;
  chunk_text?: string | undefined;
  /** Embedding vector */
  embedding: number[];
  /** Token count */
  token_count?: number | undefined;
  tokens?: number | undefined;
  /** Chunk index within document */
  chunk_index?: number | undefined;
  /** Optional title */
  title?: string | undefined;
  /** Optional filename */
  filename?: string | undefined;
  /** Additional metadata */
  metadata?: Record<string, unknown> | undefined;
}

// =============================================================================
// Content Example Types
// =============================================================================

/**
 * Metadata for content examples (press releases, blog posts, etc.)
 */
export interface ContentExampleMetadata {
  /** Type of content (e.g., 'press_release', 'blog_post') */
  type: string;
  /** Title of the content */
  title: string;
  /** Full content text */
  content: string;
  /** Categories this content belongs to */
  categories?: string[] | undefined;
  /** Tags for the content */
  tags?: string[] | undefined;
  /** Short description */
  description?: string | undefined;
  /** Additional content data */
  content_data?: Record<string, unknown> | undefined;
  /** Extra metadata */
  metadata?: Record<string, unknown> | undefined;
  /** Creation timestamp */
  created_at?: string | undefined;
}

// =============================================================================
// Collection Statistics Types
// =============================================================================

/**
 * Statistics for a Qdrant collection
 */
export interface CollectionStats {
  /** Collection name */
  name: string;
  /** Total number of vectors */
  vectors_count?: number | undefined;
  /** Number of indexed vectors */
  indexed_vectors_count?: number | undefined;
  /** Total number of points */
  points_count?: number | undefined;
  /** Number of segments */
  segments_count?: number | undefined;
  /** Collection status */
  status?: string | undefined;
  /** Optimizer status */
  optimizer_status?: string | undefined;
  /** Error message if retrieval failed */
  error?: string | undefined;
}

// =============================================================================
// Filter Types
// =============================================================================

/**
 * Qdrant filter condition
 */
export interface FilterCondition {
  /** Field key to filter on */
  key: string;
  /** Match condition */
  match?: {
    /** Exact value match */
    value?: string | number | boolean | undefined;
    /** Match any of these values */
    any?: (string | number)[];
    /** Text search match */
    text?: string | undefined;
  };
  /** Range condition */
  range?: {
    /** Greater than */
    gt?: number | string | undefined;
    /** Greater than or equal */
    gte?: number | string | undefined;
    /** Less than */
    lt?: number | string | undefined;
    /** Less than or equal */
    lte?: number | string | undefined;
  };
}

/** Matches a point whose payload field is missing, null or `[]`. */
export interface IsEmptyCondition {
  is_empty: { key: string };
}

/**
 * Qdrant filter object
 */
export interface QdrantFilter {
  /** All conditions must match */
  must?: Array<FilterCondition | IsEmptyCondition> | undefined;
  /** None of these conditions should match */
  must_not?: FilterCondition[] | undefined;
  /** At least one condition should match */
  should?: Array<FilterCondition | IsEmptyCondition> | undefined;
}

// =============================================================================
// Field Value Types
// =============================================================================

/**
 * Field value with count for faceted search
 */
export interface FieldValueCount {
  /** Field value */
  value: string;
  /** Number of documents with this value */
  count: number;
}

/**
 * Date range for a field
 */
export interface DateRange {
  /** Minimum date value */
  min: string | null;
  /** Maximum date value */
  max: string | null;
}
