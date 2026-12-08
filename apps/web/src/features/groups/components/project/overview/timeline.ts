import { type GroupFeedItem } from '@gruenerator/shared/groups';

export interface TimelineEntry {
  item: GroupFeedItem;
  /** Seit dem letzten Besuch von anderen geteilt oder geschrieben. */
  isNew: boolean;
}

const time = (iso: string | null) => (iso ? Date.parse(iso) || 0 : 0);

/**
 * Die neuesten `limit` Einträge, neueste zuerst. Was neu ist, entscheidet der
 * Aufrufer (`newKeys`, aus `newSinceVisit`) — dieselbe Regel wie in „Neu seit …".
 */
export function timelineEntries(
  items: readonly GroupFeedItem[],
  newKeys: ReadonlySet<string>,
  limit: number
): TimelineEntry[] {
  return [...items]
    .sort((a, b) => time(b.sharedAt) - time(a.sharedAt))
    .slice(0, limit)
    .map((item) => ({ item, isNew: newKeys.has(item.key) }));
}

/**
 * Kurzzeile zu einem Element, gelesen als „{lead} „{object}" {after} von Name":
 * „Neuer Beitrag von Lena", „Neues Notebook „X" von Lena", „„X" geteilt von Lena".
 */
export interface TimelineSentence {
  lead: string;
  /** Titel des Elements, hervorgehoben; null bei Beiträgen. */
  object: string | null;
  after: string;
  /** Auszug unter der Zeile (Beiträge: die erste Zeile). */
  quote: string | null;
}

// Was man einem Projekt hinzufügt statt teilt.
const ADDED: Partial<Record<GroupFeedItem['kind'], string>> = {
  notebook: 'Neues Notebook',
  recipe: 'Neues Rezept',
  agent: 'Neuer Agent',
  generator: 'Neuer Grünerator',
};

export function timelineSentence(item: GroupFeedItem): TimelineSentence {
  if (item.kind === 'post') {
    return { lead: 'Neuer Beitrag', object: null, after: '', quote: item.title };
  }
  const added = ADDED[item.kind];
  return added
    ? { lead: added, object: item.title, after: '', quote: null }
    : { lead: '', object: item.title, after: 'geteilt', quote: item.excerpt };
}
