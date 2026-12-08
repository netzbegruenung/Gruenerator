import { type ProjectView } from '@gruenerator/contracts';
import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { groupMentionsToPlain } from '@gruenerator/shared/utils';

/** Reiter der Projektseite. */
export type ProjectTab = ProjectView;

export const PROJECT_TAB_LABELS: Record<ProjectTab, string> = {
  uebersicht: 'Übersicht',
  chats: 'Chats',
  austausch: 'Austausch',
  inhalte: 'Inhalte',
  aufgaben: 'Aufgaben',
  widgets: 'Widgets',
};

export interface ProjectTabFlags {
  /** Wer im Projekt Chats starten darf (nicht im System-Projekt, nicht archiviert). */
  showChats: boolean;
  showAustausch: boolean;
  hasContents: boolean;
  hasBoard: boolean;
}

/**
 * Nur Reiter mit Inhalt; Übersicht und Widgets stehen immer da. Die Widgets
 * sind auch der Weg zu ihnen auf schmalen Bildschirmen, wo die Übersicht ohne
 * Seitenleiste auskommt.
 */
export function visibleProjectViews(f: ProjectTabFlags): ProjectView[] {
  const views: ProjectView[] = ['uebersicht'];
  if (f.showChats) views.push('chats');
  if (f.showAustausch) views.push('austausch');
  if (f.hasContents) views.push('inhalte');
  if (f.hasBoard) views.push('aufgaben');
  views.push('widgets');
  return views;
}

/**
 * Welcher Reiter offen ist: `?ansicht=` gewinnt, ein Link auf einen Beitrag
 * (`?beitrag=`) öffnet den Austausch, sonst der Startreiter der Person, sonst
 * die Übersicht. Ein Reiter, den es im Projekt (gerade) nicht gibt, fällt auf
 * die Übersicht zurück, statt eine leere Seite zu zeigen.
 */
export function resolveProjectTab(
  param: string | null,
  hasBeitragLink: boolean,
  startView: string | null | undefined,
  visible: readonly ProjectView[]
): ProjectTab {
  const isVisible = (v: string | null | undefined): v is ProjectView =>
    !!v && (visible as readonly string[]).includes(v);
  if (isVisible(param)) return param;
  if (hasBeitragLink && visible.includes('austausch')) return 'austausch';
  if (isVisible(startView)) return startView;
  return 'uebersicht';
}

/**
 * Reihenfolge der Widgets: zuerst die gespeicherte, dann alle übrigen in der
 * Standardreihenfolge — so taucht ein neues Widget auf, ohne dass jemand die
 * eigene Reihenfolge verliert. Unbekannte Kennungen fallen heraus.
 */
export function orderWidgets<T extends string>(
  available: readonly T[],
  saved: readonly string[]
): T[] {
  const known = saved.filter((id): id is T => (available as readonly string[]).includes(id));
  const unique = [...new Set(known)];
  return [...unique, ...available.filter((id) => !unique.includes(id))];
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
