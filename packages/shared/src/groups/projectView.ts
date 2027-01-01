import { type ProjectView } from '@gruenerator/contracts';

import { groupMentionsToPlain } from '../utils/groupMentions.js';

import { type GroupFeedItem, projectAreaOf } from './feed.js';

/** Was die Projektseite zeigt: die Übersicht mit den Widgets oder ein Widget in voller Breite. */
export type ProjectPageView = Extract<
  ProjectView,
  'uebersicht' | 'workplace' | 'aufgaben' | 'austausch'
>;

/** Filter im Workplace; steht als `?art=` in der Adresse. */
export const WORKPLACE_FILTERS = [
  { id: 'alle', label: 'Alle' },
  { id: 'dokumente', label: 'Dokumente' },
  { id: 'medien', label: 'Medien' },
] as const;
export type WorkplaceFilter = (typeof WORKPLACE_FILTERS)[number]['id'];

const isWorkplaceFilter = (v: string | null): v is WorkplaceFilter =>
  WORKPLACE_FILTERS.some((f) => f.id === v);

/** Frühere Reiter: Links darauf bleiben gültig (F0) und führen ans neue Ziel. */
const FORMER_TABS: Record<string, { view: ProjectPageView; filter?: WorkplaceFilter }> = {
  office: { view: 'workplace', filter: 'dokumente' },
  inhalte: { view: 'workplace', filter: 'dokumente' },
  studio: { view: 'workplace', filter: 'medien' },
  chats: { view: 'uebersicht' },
  widgets: { view: 'uebersicht' },
};

/**
 * Welche Ansicht eine Adresse meint. `?ansicht=` gewinnt, ein Link auf einen
 * Beitrag (`?beitrag=`) öffnet den Austausch, sonst die Übersicht. Eine Ansicht,
 * die es im Projekt (gerade) nicht gibt, fällt auf die Übersicht zurück, statt
 * eine leere Seite zu zeigen.
 */
export function resolveProjectView(
  params: { ansicht: string | null; art: string | null; beitrag: string | null },
  available: { austausch: boolean; aufgaben: boolean }
): { view: ProjectPageView; filter: WorkplaceFilter } {
  const filter = isWorkplaceFilter(params.art) ? params.art : 'alle';
  const former = params.ansicht ? FORMER_TABS[params.ansicht] : undefined;
  if (former) return { view: former.view, filter: former.filter ?? filter };
  switch (params.ansicht) {
    case 'workplace':
    case 'uebersicht':
      return { view: params.ansicht, filter };
    case 'aufgaben':
      return { view: available.aufgaben ? 'aufgaben' : 'uebersicht', filter };
    case 'austausch':
      return { view: available.austausch ? 'austausch' : 'uebersicht', filter };
    default:
      return { view: params.beitrag && available.austausch ? 'austausch' : 'uebersicht', filter };
  }
}

/** Was der Workplace zeigt: Angeheftetes zuerst (so kommt der Feed), dann das Neueste. */
export function workplaceItems(
  items: readonly GroupFeedItem[],
  filter: WorkplaceFilter = 'alle'
): GroupFeedItem[] {
  return items.filter((item) => {
    const area = projectAreaOf(item);
    if (area === 'office') return filter !== 'medien';
    return area === 'studio' && filter !== 'dokumente';
  });
}

export interface NewSinceVisit {
  posts: GroupFeedItem[];
  contents: GroupFeedItem[];
  /** Neueste zuerst, Beiträge und Inhalte gemischt. */
  latest: GroupFeedItem[];
}

const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0);

/**
 * Was andere seit dem letzten Besuch geteilt oder geschrieben haben. Ohne
 * Lesestand (erster Besuch) gibt es kein „Neu" — sonst wäre beim ersten Öffnen
 * das ganze Projekt neu.
 */
export function newSinceVisit(
  items: readonly GroupFeedItem[],
  lastSeenAt: string | null | undefined,
  currentUserId: string | null
): NewSinceVisit {
  const since = time(lastSeenAt);
  if (!since) return { posts: [], contents: [], latest: [] };
  const fresh = items
    .filter((i) => time(i.sharedAt) > since && (!currentUserId || i.sharedById !== currentUserId))
    .sort((a, b) => time(b.sharedAt) - time(a.sharedAt));
  return {
    posts: fresh.filter((i) => i.kind === 'post'),
    contents: fresh.filter((i) => i.kind !== 'post'),
    latest: fresh,
  };
}

/** „Neu seit Montag", „Neu seit gestern", „Neu seit 7. Dez." */
export function newSinceLabel(lastSeenAt: string, now: Date = new Date()): string {
  const seen = new Date(lastSeenAt);
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(seen)) / 86_400_000);
  if (days <= 0) return 'Neu seit heute';
  if (days === 1) return 'Neu seit gestern';
  if (days < 7) return `Neu seit ${seen.toLocaleDateString('de-DE', { weekday: 'long' })}`;
  return `Neu seit ${seen.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}`;
}

/** Der Auftrag hinter „Zusammenfassen": die neuen Einträge stehen drin, der Chat muss nichts suchen. */
export function summaryPrompt(projectName: string, label: string, items: readonly GroupFeedItem[]) {
  const lines = items.slice(0, 20).map((i) => {
    const who = i.sharedByName ?? 'Jemand';
    if (i.kind === 'post') {
      const body = groupMentionsToPlain(i.post?.body ?? i.title)
        .replace(/\s+/g, ' ')
        .trim();
      return `- ${who} schreibt: ${body.length > 400 ? `${body.slice(0, 399)}…` : body}`;
    }
    const note = i.share?.note ? ` (Notiz: ${i.share.note})` : '';
    return `- ${who} hat „${i.title}“ geteilt${note}`;
  });
  return [
    `${label} im Projekt „${projectName}“:`,
    ...lines,
    '',
    'Fasse kurz zusammen, was davon wichtig ist und was für mich zu tun ist.',
  ].join('\n');
}
