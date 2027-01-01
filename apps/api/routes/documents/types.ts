/**
 * Shared type definitions for document routes
 */

import type { AuthenticatedRequest } from '../../middleware/types.js';
import type { Request } from 'express';
import type { ParamsDictionary } from 'express-serve-static-core';

// Use Express.Request directly - it already has user?: Express.User with proper type augmentation
export type DocumentRequest<P = ParamsDictionary> = Request<P>;

// Re-export for convenience
export type { AuthenticatedRequest };

// ============================================================================
// Request Body Types
// ============================================================================

export interface UploadManualRequestBody {
  title: string;
}

export interface AddTextRequestBody {
  title: string;
  content: string;
}

export interface SetModeRequestBody {
  mode: 'manual' | 'wolke';
}

export interface SearchDocumentsRequestBody {
  query: string;
  limit?: number | undefined;
  searchMode?: 'hybrid' | 'text' | 'vector' | undefined;
  documentIds?: string[] | undefined;
}

export interface SearchContentRequestBody {
  query: string;
  documentIds: string[];
  limit?: number | undefined;
  mode?: 'hybrid' | 'keyword' | 'vector' | undefined;
}

export interface CrawlUrlRequestBody {
  url: string;
  title: string;
}

// ============================================================================
// Query Parameter Types
// ============================================================================

export interface QdrantListQuery {
  sourceType?: string | undefined;
  limit?: string | undefined;
}

// ============================================================================
// Response Types
// ============================================================================

export interface WolkeImportResult {
  filename: string;
  success: boolean;
  skipped?: boolean | undefined;
  reason?: string | undefined;
  documentId?: string | undefined;
  vectorsCreated?: number | undefined;
  error?: string | undefined;
}

export interface SearchResultCompatible {
  id: string;
  title: string;
  filename: string;
  relevantText: string;
  created_at: string;
  similarity_score: number;
  relevance_info?: string | undefined;
  search_type: string;
}

export interface HybridTestResult {
  query: string;
  vector_search: unknown;
  hybrid_search: unknown;
}
