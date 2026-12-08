import { type ProjectView } from '@gruenerator/contracts';

import { groupMentionsToPlain } from '../utils/groupMentions.js';

import { type GroupFeedItem, projectAreaOf } from './feed.js';

/** Reiter der Projektseite. */
export type ProjectTab = ProjectView;

export const PROJECT_TAB_LABELS: Record<ProjectTab, string> = {
  uebersicht: 'Übersicht',
  chats: 'Chats',
  austausch: 'Austausch',
  // Kein Reiter mehr: der Kontext steht im Dialog am festen Widget; der Wert bleibt (F0).
  inhalte: 'Kontext',
  office: 'Office',
  studio: 'Studio',
  aufgaben: 'Aufgaben',
  // Kein Reiter mehr, Widgets stehen in den Einstellungen; der Wert bleibt (F0).
  widgets: 'Widgets',
};

export interface ProjectTabFlags {
  /** Wer im Projekt Chats starten darf (nicht im System-Projekt, nicht archiviert). */
  showChats: boolean;
  showAustausch: boolean;
  hasOffice: boolean;
  hasStudio: boolean;
  hasBoard: boolean;
}

/** Nur Reiter mit Inhalt; die Übersicht steht immer da. Reihenfolge wie im Entwurf. */
export function visibleProjectViews(f: ProjectTabFlags): ProjectView[] {
  const views: ProjectView[] = ['uebersicht'];
  if (f.showChats) views.push('chats');
  if (f.showAustausch) views.push('austausch');
  if (f.hasOffice) views.push('office');
  if (f.hasStudio) views.push('studio');
  if (f.hasBoard) views.push('aufgaben');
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
  // Der frühere Reiter „Kontext“ ist im Office aufgegangen (Wert bleibt F0).
  const current = (v: string | null | undefined) => (v === 'inhalte' ? 'office' : v);
  if (isVisible(current(param))) return current(param) as ProjectView;
  if (hasBeitragLink && visible.includes('austausch')) return 'austausch';
  if (isVisible(current(startView))) return current(startView) as ProjectView;
  return 'uebersicht';
}

/** Welcher Reiter einen Eintrag zeigt; `null`, wo kein Reiter dafür da ist (Kontext, Rezepte). */
export function tabOfItem(item: GroupFeedItem): ProjectTab | null {
  if (item.kind === 'post') return 'austausch';
  const area = projectAreaOf(item);
  return area === 'office' || area === 'studio' ? area : null;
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

/** Punkte an den Reitern: Beiträge im Austausch, Inhalte in Office und Studio; besuchte Reiter 0. */
export function newCountsByTab(
  news: NewSinceVisit,
  visited: ReadonlySet<ProjectTab>
): Partial<Record<ProjectTab, number>> {
  const inTab = (tab: ProjectTab) => news.contents.filter((i) => tabOfItem(i) === tab).length;
  return {
    austausch: visited.has('austausch') ? 0 : news.posts.length,
    office: visited.has('office') ? 0 : inTab('office'),
    studio: visited.has('studio') ? 0 : inTab('studio'),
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
