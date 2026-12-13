import {
  GROUP_FEED_KINDS,
  feedItemDisplayKind,
  projectAreaOf,
  type GroupFeedItem,
  type GroupFeedKind,
} from '@gruenerator/shared/groups';

const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0);

/** Einträge eines Bereichs (Office oder Studio), neueste zuerst. */
export function areaItems(
  items: readonly GroupFeedItem[],
  area: 'office' | 'studio'
): GroupFeedItem[] {
  return items
    .filter((item) => projectAreaOf(item) === area)
    .sort((a, b) => time(b.sharedAt) - time(a.sharedAt));
}

/** Arten, die in `items` vorkommen (Präsentationen als `pres`), in Reihenfolge der Registry. */
export function kindFilters(
  items: readonly GroupFeedItem[]
): { kind: GroupFeedKind; label: string }[] {
  const present = new Set(items.map(feedItemDisplayKind));
  return GROUP_FEED_KINDS.filter((k) => present.has(k.id)).map((k) => ({
    kind: k.id,
    label: k.plural,
  }));
}
