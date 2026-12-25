/**
 * Type definitions for auth routes
 */

import { type Request } from 'express';

import { type UserProfile } from '../../services/user/types.js';

import type { ParamsDictionary } from 'express-serve-static-core';

// ============================================================================
// Request Types
// ============================================================================

/**
 * Authenticated request with user attached
 */
export interface AuthRequest<P = ParamsDictionary> extends Request<P> {
  user?: UserProfile | undefined;
}

// ============================================================================
// Content Route Types
// ============================================================================

export interface SaveToLibraryBody {
  content: string;
  generatorType?: string | undefined;
  title?: string | undefined;
  metadata?: Record<string, unknown> | undefined;
}

export interface SavedTextMetadataBody {
  title?: string | undefined;
  generator_type?: string | undefined;
  metadata?: Record<string, unknown> | undefined;
}

export interface SavedTextContentBody {
  content: string;
}

export interface BulkDeleteBody {
  ids: string[];
}

export interface SearchSavedTextsBody {
  query: string;
  limit?: number | undefined;
  threshold?: number | undefined;
}
