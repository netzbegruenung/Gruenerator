/**
 * Welche Stufe (Hoch/Normal/Niedrig) ein Treffer in seinem Notebook hat.
 *
 * Eigene Notebooks: die Stufe am Verknüpfungspunkt Notebook ↔ Datei.
 * LV-Notebooks: die Stufe der Kategorie (`content_type`), gesetzt von den
 * Admins des LV. Alle anderen Sammlungen haben keine.
 *
 * Einmal je Anfrage geladen (`loadPriorityLookup`), dann synchron vor jeder
 * Sortierung angehängt (`withPriorities`) — der Stream-Pfad sucht je
 * Teilfrage parallel und soll dafür nicht jedes Mal nachfragen. Ein
 * Lesefehler kostet nur die Stufe, nie die Antwort.
 */

import { type NotebookSourcePriority } from '@gruenerator/contracts';

import { NotebookQdrantHelper } from '../../database/services/NotebookQdrantHelper.js';
import { createLogger } from '../../utils/logger.js';
import {
  getCategoryPriorityMap,
  lvIdForSystemCollection,
} from '../landesverband/categoryPriorities.js';

import type { ExpandedChunkResult } from '../search/types.js';

const log = createLogger('resolvePriorities');

export type PriorityLookup = (
  result: Pick<ExpandedChunkResult, 'collection_id' | 'document_id' | 'content_type'>
) => NotebookSourcePriority | null;

export interface PriorityDeps {
  userLinks: (
    collectionId: string
  ) => Promise<Array<{ document_id: string; priority: NotebookSourcePriority | null }>>;
  lvMap: (lvId: string) => Promise<Map<string, NotebookSourcePriority>>;
  lvIdFor: (collectionId: string) => string | null;
}

let helper: NotebookQdrantHelper | null = null;
const defaultDeps: PriorityDeps = {
  userLinks: (collectionId) =>
    (helper ??= new NotebookQdrantHelper()).getCollectionDocuments(collectionId, {
      rethrow: true,
    }),
  lvMap: getCategoryPriorityMap,
  lvIdFor: lvIdForSystemCollection,
};

type CollectionPriorities =
  | { kind: 'document'; byDocument: Map<string, NotebookSourcePriority> }
  | { kind: 'category'; byCategory: Map<string, NotebookSourcePriority> };

export async function loadPriorityLookup(
  collections: ReadonlyArray<{ id: string; isSystem: boolean }>,
  deps: PriorityDeps = defaultDeps
): Promise<PriorityLookup> {
  const byCollection = new Map<string, CollectionPriorities>();
  await Promise.all(
    collections.map(async ({ id, isSystem }) => {
      try {
        if (!isSystem) {
          const byDocument = new Map<string, NotebookSourcePriority>();
          for (const link of await deps.userLinks(id)) {
            if (link.priority) byDocument.set(link.document_id, link.priority);
          }
          if (byDocument.size > 0) byCollection.set(id, { kind: 'document', byDocument });
          return;
        }
        const lvId = deps.lvIdFor(id);
        if (!lvId) return;
        const byCategory = await deps.lvMap(lvId);
        if (byCategory.size > 0) byCollection.set(id, { kind: 'category', byCategory });
      } catch (error) {
        log.warn(`[resolvePriorities] ${id}: ${(error as Error).message} — ohne Stufen weiter`);
      }
    })
  );

  return (result) => {
    const entry = result.collection_id ? byCollection.get(result.collection_id) : undefined;
    if (!entry) return null;
    if (entry.kind === 'document') return entry.byDocument.get(result.document_id) ?? null;
    return result.content_type ? (entry.byCategory.get(result.content_type) ?? null) : null;
  };
}

/**
 * Eine Suche über mehrere eigene Notebooks (`scopeCollectionIds`) markiert jeden Treffer mit der
 * ersten Sammlung; seine Stufe kann aber in jedem der Notebooks gesetzt sein. Hoch schlägt
 * Niedrig, Niedrig schlägt keine Stufe.
 */
export function scopedPriorityLookup(
  lookup: PriorityLookup,
  collectionIds: readonly string[]
): PriorityLookup {
  if (collectionIds.length <= 1) return lookup;
  return (result) => {
    let found: NotebookSourcePriority | null = null;
    for (const id of collectionIds) {
      const priority = lookup({ ...result, collection_id: id });
      if (priority === 'high') return 'high';
      found ??= priority;
    }
    return found;
  };
}

export function withPriorities(
  results: ExpandedChunkResult[],
  lookup: PriorityLookup
): ExpandedChunkResult[] {
  return results.map((r) => {
    const priority = lookup(r);
    return priority ? { ...r, priority } : r;
  });
}
