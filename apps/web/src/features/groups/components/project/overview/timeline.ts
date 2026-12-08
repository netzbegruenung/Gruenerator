import { type GroupFeedItem } from '@gruenerator/shared/groups';

export type TimelineDayLabel = 'Heute' | 'Gestern' | 'Diese Woche' | 'Früher';

export interface TimelineEntry {
  item: GroupFeedItem;
  /** Seit dem letzten Besuch von anderen geteilt oder geschrieben. */
  isNew: boolean;
}

export interface TimelineDay {
  label: TimelineDayLabel;
  entries: TimelineEntry[];
}

const time = (iso: string | null) => (iso ? Date.parse(iso) || 0 : 0);
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

function dayLabel(iso: string | null, now: Date): TimelineDayLabel {
  if (!iso) return 'Früher';
  const days = Math.round((startOfDay(now) - startOfDay(new Date(iso))) / 86_400_000);
  if (days <= 0) return 'Heute';
  if (days === 1) return 'Gestern';
  if (days < 7) return 'Diese Woche';
  return 'Früher';
}

/**
 * Die neuesten `limit` Einträge, neueste zuerst, nach Tagen gruppiert. Was neu
 * ist, entscheidet der Aufrufer (`newKeys`, aus `newSinceVisit`) — dieselbe
 * Regel wie in „Neu seit …".
 */
export function timelineDays(
  items: readonly GroupFeedItem[],
  newKeys: ReadonlySet<string>,
  limit: number,
  now: Date = new Date()
): TimelineDay[] {
  const days: TimelineDay[] = [];
  const sorted = [...items].sort((a, b) => time(b.sharedAt) - time(a.sharedAt)).slice(0, limit);
  for (const item of sorted) {
    const label = dayLabel(item.sharedAt, now);
    const last = days[days.length - 1];
    const entry = { item, isNew: newKeys.has(item.key) };
    if (last?.label === label) last.entries.push(entry);
    else days.push({ label, entries: [entry] });
  }
  return days;
}

/** Was jemand mit einem Element getan hat: „hat einen Beitrag geschrieben", „hat „X" geteilt". */
export interface TimelineSentence {
  verb: string;
  /** Titel des Elements, hervorgehoben im Satz; null bei Beiträgen. */
  object: string | null;
  after: string;
  /** Auszug unter dem Satz (Beiträge: die erste Zeile). */
  quote: string | null;
}

// Was man einem Projekt hinzufügt statt teilt — mit Artikel, damit der Satz trägt.
const ADDED: Partial<Record<GroupFeedItem['kind'], string>> = {
  notebook: 'das Notebook',
  recipe: 'das Rezept',
  agent: 'den Agent',
  generator: 'den Grünerator',
};

export function timelineSentence(item: GroupFeedItem): TimelineSentence {
  if (item.kind === 'post') {
    return { verb: 'hat einen Beitrag geschrieben', object: null, after: '', quote: item.title };
  }
  const added = ADDED[item.kind];
  return added
    ? { verb: `hat ${added}`, object: item.title, after: 'hinzugefügt', quote: null }
    : { verb: 'hat', object: item.title, after: 'geteilt', quote: item.excerpt };
}
