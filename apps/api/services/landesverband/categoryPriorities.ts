/**
 * Priorität je Kategorie im Notebook eines Landesverbands.
 *
 * Alle deutschen LV-Notebooks liegen gemeinsam in `landesverbaende_documents`
 * und tragen die Kategorie als `content_type`. Nur diese Sammlungen haben
 * Kategorie-Prioritäten: `parteitage-system` liest dieselben Punkte, ist aber
 * kein LV-Notebook, und Österreich liegt in einer eigenen Sammlung ohne
 * `content_type`.
 */

import { type NotebookSourcePriority } from '@gruenerator/contracts';
import { LANDESVERBAENDE } from '@gruenerator/shared/agents';
import { and, eq } from 'drizzle-orm';

import { COLLECTION_MAP } from '../../config/collectionMap.js';
import { NOTEBOOK_COLLECTION_MAP } from '../../config/notebookCollectionMap.js';
import { getSystemCollectionConfig } from '../../config/systemCollectionsConfig.js';
import { landesverbandCategoryPriorities } from '../../database/schema/index.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { facetValueCounts } from '../notebook/collectionFacets.js';

const LV_COLLECTION = 'landesverbaende_documents';
const CATEGORY_FIELD = 'content_type';

/** System-Sammlung (`{id}-system`) des LV-Notebooks, `null` ohne Kategorie-Sammlung. */
export function systemCollectionIdForLv(lvId: string): string | null {
  const lv = LANDESVERBAENDE.find((entry) => entry.id === lvId);
  if (!lv) return null;
  for (const key of NOTEBOOK_COLLECTION_MAP[lv.notebookId] ?? []) {
    const mapping = COLLECTION_MAP[key];
    if (mapping && 'qdrantCollection' in mapping && mapping.qdrantCollection === LV_COLLECTION) {
      return mapping.systemId;
    }
  }
  return null;
}

/** Umkehrung von {@link systemCollectionIdForLv}; `null` für alles andere. */
export function lvIdForSystemCollection(collectionId: string): string | null {
  if (!getSystemCollectionConfig(collectionId)) return null;
  return LANDESVERBAENDE.find((lv) => systemCollectionIdForLv(lv.id) === collectionId)?.id ?? null;
}

export async function getCategoryPriorityMap(
  lvId: string
): Promise<Map<string, NotebookSourcePriority>> {
  const rows = await getDrizzleInstance()
    .select()
    .from(landesverbandCategoryPriorities)
    .where(eq(landesverbandCategoryPriorities.landesverband_id, lvId));
  return new Map(rows.map((row) => [row.content_type, row.priority]));
}

export interface CategoryPriorityEntry {
  contentType: string;
  documentCount: number;
  priority: NotebookSourcePriority;
}

/**
 * Die Kategorien, die im Notebook dieses LV tatsächlich vorkommen, mit Anzahl
 * und Stufe. Leer, wenn das LV keine Kategorie-Sammlung hat.
 */
export async function listCategoryPriorities(lvId: string): Promise<CategoryPriorityEntry[]> {
  const collectionId = systemCollectionIdForLv(lvId);
  const config = collectionId ? getSystemCollectionConfig(collectionId) : null;
  if (!config) return [];
  const [counts, stored] = await Promise.all([
    facetValueCounts(config, CATEGORY_FIELD),
    getCategoryPriorityMap(lvId),
  ]);
  return counts.map((c) => ({
    contentType: c.value,
    documentCount: c.count,
    priority: stored.get(c.value) ?? 'normal',
  }));
}

export async function setCategoryPriority(
  lvId: string,
  contentType: string,
  priority: NotebookSourcePriority,
  userId: string
): Promise<void> {
  const db = getDrizzleInstance();
  if (priority === 'normal') {
    await db
      .delete(landesverbandCategoryPriorities)
      .where(
        and(
          eq(landesverbandCategoryPriorities.landesverband_id, lvId),
          eq(landesverbandCategoryPriorities.content_type, contentType)
        )
      );
    return;
  }
  const now = new Date();
  await db
    .insert(landesverbandCategoryPriorities)
    .values({
      landesverband_id: lvId,
      content_type: contentType,
      priority,
      updated_by: userId,
      updated_at: now,
    })
    .onConflictDoUpdate({
      target: [
        landesverbandCategoryPriorities.landesverband_id,
        landesverbandCategoryPriorities.content_type,
      ],
      set: { priority, updated_by: userId, updated_at: now },
    });
}
