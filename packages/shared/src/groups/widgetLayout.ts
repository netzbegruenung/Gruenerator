import {
  DEFAULT_HIDDEN_SIDEBAR_CARDS,
  DEFAULT_MAIN_WIDGETS,
  projectSidebarCardSchema,
  type ProjectSidebarCard,
} from '@gruenerator/contracts';

/** Was ein Projekt anbietet; welche Widgets es darin gibt, folgt daraus. */
export interface WidgetAvailability {
  isSystem: boolean;
  /** Projekt mit Mitgliedern (alles außer dem System-Projekt). */
  isTeam: boolean;
  /** Chats-Widget: wer hier Chats starten darf. */
  hasChats: boolean;
  /** Links-Widget: Links vorhanden und die Seite kann sie bearbeiten. */
  hasLinks: boolean;
}

/** Namen der Widgets, wie sie im Kopf und in den Einstellungen stehen. */
export const PROJECT_SIDEBAR_CARD_LABELS: Record<ProjectSidebarCard, string> = {
  anweisungen: 'Anweisungen',
  gedaechtnis: 'Gedächtnis',
  wiederkehrend: 'Wiederkehrend',
  rezepte: 'Rezepte',
  notebooks: 'Notebooks',
  aufgaben: 'Aufgaben',
  inhalte: 'Kontext',
  cloud: 'Cloud',
  links: 'Links',
  mitglieder: 'Mitglieder',
  aktivitaet: 'Aktivität',
  chats: 'Chats',
};

/** Widgets, die die KI im Projekt steuern: ausgeblendet wirken sie weiter. */
export const AI_CONTEXT_CARDS: ReadonlySet<ProjectSidebarCard> = new Set([
  'gedaechtnis',
  'wiederkehrend',
]);

/**
 * Welche Widgets es in diesem Projekt gibt, in Standardreihenfolge. Ausblenden
 * ist eine Sicht pro Person. Anweisungen, Kontext und Rezepte sind keine
 * Widgets: sie stehen fest als Zeilen im Widget „Projekt" (`ProjectFixedWidget`),
 * weil sie bestimmen, womit jeder Chat hier arbeitet. Ihre Kennungen bleiben
 * (F0, gespeicherte Reihenfolgen); `orderWidgets` lässt sie fallen.
 */
export function availableWidgets(a: WidgetAvailability): ProjectSidebarCard[] {
  const available: Record<ProjectSidebarCard, boolean> = {
    aktivitaet: true,
    anweisungen: false,
    gedaechtnis: !a.isSystem,
    wiederkehrend: !a.isSystem,
    rezepte: false,
    // Notebooks zählen zum Kontext.
    notebooks: false,
    aufgaben: !a.isSystem,
    inhalte: false,
    cloud: !a.isSystem,
    links: a.hasLinks,
    mitglieder: a.isTeam,
    chats: a.hasChats,
  };
  return (Object.keys(available) as ProjectSidebarCard[]).filter((c) => available[c]);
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

/** Weicht die gespeicherte Auswahl vom Standard ab? Dann lohnt „Standard wiederherstellen". */
export function isWidgetLayoutCustomized(
  savedOrder: readonly string[],
  savedHidden: readonly string[],
  savedMain: readonly string[]
): boolean {
  const same = (a: readonly string[], b: readonly string[]) =>
    a.length === b.length && a.every((c) => b.includes(c));
  return (
    savedOrder.length > 0 ||
    !same(savedHidden, DEFAULT_HIDDEN_SIDEBAR_CARDS) ||
    !same(savedMain, DEFAULT_MAIN_WIDGETS)
  );
}

/**
 * Wo die Widgets stehen: im breiten Hauptbereich oder in der Seitenleiste,
 * je in Reihenfolge; `hidden` sind die ausgeschalteten (aus beiden Spalten).
 */
export interface ProjectWidgetLayout {
  main: ProjectSidebarCard[];
  side: ProjectSidebarCard[];
  hidden: ProjectSidebarCard[];
}

/** Die gespeicherte Sicht einer Person, aufgeteilt auf die beiden Spalten. */
export function splitWidgetLayout(
  available: readonly ProjectSidebarCard[],
  saved: { order: readonly string[]; hidden: readonly string[]; main: readonly string[] }
): ProjectWidgetLayout {
  const ordered = orderWidgets(available, saved.order);
  return {
    main: ordered.filter((c) => saved.main.includes(c)),
    side: ordered.filter((c) => !saved.main.includes(c)),
    hidden: ordered.filter((c) => saved.hidden.includes(c)),
  };
}

/**
 * Ein Zug in den Einstellungen ändert Spalten, Reihenfolge und Auswahl in einem
 * Rutsch. Ausgeblendete, die es hier gerade nicht gibt, bleiben ausgeblendet.
 */
export function widgetLayoutPrefs(
  layout: ProjectWidgetLayout,
  savedHidden: readonly string[],
  available: readonly ProjectSidebarCard[]
): {
  widgetOrder: ProjectSidebarCard[];
  mainWidgets: ProjectSidebarCard[];
  hiddenSidebarCards: ProjectSidebarCard[];
} {
  const elsewhere = savedHidden.filter(
    (c): c is ProjectSidebarCard => !(available as readonly string[]).includes(c)
  );
  return {
    widgetOrder: [...layout.main, ...layout.side],
    mainWidgets: [...layout.main],
    hiddenSidebarCards: [...layout.hidden, ...elsewhere],
  };
}

/**
 * Eine Karte ein- oder ausblenden. Gespeicherte Kennungen, die dieser Client
 * nicht kennt, fallen weg (ein älterer Server würde sie mit 400 ablehnen).
 */
export function toggleHiddenCard(
  savedHidden: readonly string[],
  card: ProjectSidebarCard,
  hidden: boolean
): ProjectSidebarCard[] {
  const known = savedHidden.flatMap((id) => {
    const parsed = projectSidebarCardSchema.safeParse(id);
    return parsed.success ? [parsed.data] : [];
  });
  const rest = known.filter((id) => id !== card);
  return hidden ? [...rest, card] : rest;
}
