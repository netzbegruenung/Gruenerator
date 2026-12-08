import { DEFAULT_HIDDEN_SIDEBAR_CARDS, type ProjectSidebarCard } from '@gruenerator/contracts';

/** Was ein Projekt anbietet; welche Widgets es darin gibt, folgt daraus. */
export interface WidgetAvailability {
  isSystem: boolean;
  /** Projekt mit Mitgliedern (alles außer dem System-Projekt). */
  isTeam: boolean;
  canShare: boolean;
  hasRecipes: boolean;
  hasNotebooks: boolean;
  /** Links-Widget: Links vorhanden und die Seite kann sie bearbeiten. */
  hasLinks: boolean;
}

/** Welche Widgets es in diesem Projekt gibt, in Standardreihenfolge. Ausblenden ist eine Sicht pro Person. */
export function availableWidgets(a: WidgetAvailability): ProjectSidebarCard[] {
  const available: Record<ProjectSidebarCard, boolean> = {
    anweisungen: !a.isSystem,
    gedaechtnis: !a.isSystem,
    wiederkehrend: !a.isSystem,
    rezepte: !a.isSystem || a.canShare || a.hasRecipes,
    notebooks: a.hasNotebooks || (a.canShare && !a.isSystem),
    aufgaben: !a.isSystem,
    inhalte: true,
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

/**
 * Ein Zug im Reiter „Widgets" ändert Reihenfolge und Auswahl in einem Rutsch.
 * Ausgeblendete, die es hier gerade nicht gibt, bleiben ausgeblendet.
 */
export function widgetLayoutPrefs(
  layout: { visible: readonly ProjectSidebarCard[]; hidden: readonly ProjectSidebarCard[] },
  savedHidden: readonly string[],
  available: readonly ProjectSidebarCard[]
): { widgetOrder: ProjectSidebarCard[]; hiddenSidebarCards: ProjectSidebarCard[] } {
  const elsewhere = savedHidden.filter(
    (c): c is ProjectSidebarCard => !(available as readonly string[]).includes(c)
  );
  return {
    widgetOrder: [...layout.visible, ...layout.hidden],
    hiddenSidebarCards: [...layout.hidden, ...elsewhere],
  };
}
