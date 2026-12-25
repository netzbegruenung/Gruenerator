/**
 * Filter Utilities
 * Qdrant filter merging and manipulation
 */

import type { QdrantFilter } from './types.js';

/**
 * Merge two Qdrant filters (supports must/must_not/should)
 */
export function mergeFilters(a: QdrantFilter = {}, b: QdrantFilter = {}): QdrantFilter {
  const out: QdrantFilter = { must: [], must_not: [], should: [] };

  if (Array.isArray(a.must)) out.must!.push(...a.must);
  if (Array.isArray(b.must)) out.must!.push(...b.must);
  if (Array.isArray(a.must_not)) out.must_not!.push(...a.must_not);
  if (Array.isArray(b.must_not)) out.must_not!.push(...b.must_not);
  if (Array.isArray(a.should)) out.should!.push(...a.should);
  if (Array.isArray(b.should)) out.should!.push(...b.should);

  // Clean up empty arrays to keep filter concise
  if (out.must!.length === 0) delete out.must;
  if (out.must_not!.length === 0) delete out.must_not;
  if (out.should!.length === 0) delete out.should;

  return out;
}
