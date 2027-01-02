import { type NotebookIndexingState } from './schemas/notebookCollections.js';

/**
 * Derive a notebook's readiness from its document rows.
 *
 * Shared by the API (which knows `vector_count` and so can catch documents that
 * report `completed` without ever having produced a vector) and the clients,
 * which fall back to this when talking to a backend that predates
 * `indexing_state`. Passing no `vector_count` simply trusts the status.
 */
export function deriveIndexingState(
  documents: ReadonlyArray<{ status?: string | null; vector_count?: number | null }>
): NotebookIndexingState {
  if (documents.length === 0) return 'empty';

  let pending = 0;
  let ready = 0;
  let failed = 0;

  for (const doc of documents) {
    const status = doc.status ?? 'completed';
    if (status === 'uploaded' || status === 'processing' || status === 'pending') {
      pending++;
    } else if (status === 'failed') {
      failed++;
    } else if (status === 'completed' && doc.vector_count === 0) {
      // Indexing reported success but left nothing searchable — for the reader
      // this is indistinguishable from a failure, so name it one.
      failed++;
    } else {
      ready++;
    }
  }

  if (pending > 0) return 'indexing';
  if (failed === 0) return 'ready';
  return ready > 0 ? 'partial' : 'failed';
}
