import { DEFAULT_HIDDEN_SIDEBAR_CARDS, type ProjectSidebarCard } from '@gruenerator/contracts';

/** Was ein Projekt anbietet; welche Widgets es darin gibt, folgt daraus. */
export interface WidgetAvailability {
  isSystem: boolean;
  /** Projekt mit Mitgliedern (alles außer dem System-Projekt). */
  isTeam: boolean;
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
  savedHidden: readonly string[]
): boolean {
  const defaults: readonly string[] = DEFAULT_HIDDEN_SIDEBAR_CARDS;
  return (
    savedOrder.length > 0 ||
    savedHidden.length !== defaults.length ||
    savedHidden.some((c) => !defaults.includes(c))
  );
}

/** Reihenfolge aller Widgets und welche davon aus sind — so, wie die Einstellungen sie zeigen. */
export interface ProjectWidgetLayout {
  order: ProjectSidebarCard[];
  hidden: ProjectSidebarCard[];
}

/**
 * Ein Zug in den Einstellungen ändert Reihenfolge und Auswahl in einem Rutsch.
 * Ausgeblendete, die es hier gerade nicht gibt, bleiben ausgeblendet.
 */
export function widgetLayoutPrefs(
  layout: ProjectWidgetLayout,
  savedHidden: readonly string[],
  available: readonly ProjectSidebarCard[]
): { widgetOrder: ProjectSidebarCard[]; hiddenSidebarCards: ProjectSidebarCard[] } {
  const elsewhere = savedHidden.filter(
    (c): c is ProjectSidebarCard => !(available as readonly string[]).includes(c)
  );
  return {
    widgetOrder: [...layout.order],
    hiddenSidebarCards: [...layout.hidden, ...elsewhere],
  };
}
