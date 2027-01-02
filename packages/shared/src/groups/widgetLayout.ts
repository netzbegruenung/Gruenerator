import {
  DEFAULT_HIDDEN_SIDEBAR_CARDS,
  DEFAULT_MAIN_WIDGETS,
  projectSidebarCardSchema,
  type ProjectSidebarCard,
} from '@gruenerator/contracts';

/** Was ein Projekt anbietet; welche Widgets es darin gibt, folgt daraus. */
export interface WidgetAvailability {
  isSystem: boolean;
  /** Aufgaben-Widget: ein Board ist verknüpft, oder die Person kann eins verknüpfen. */
  hasTasks: boolean;
  /** Chats-Widget: wer hier Chats starten darf. */
  hasChats: boolean;
  /** Links-Widget: Links vorhanden und die Seite kann sie bearbeiten. */
  hasLinks: boolean;
  /** Austausch: es gibt Beiträge oder jemanden, der sie lesen könnte. */
  hasAustausch: boolean;
  /** Wiederkehrende Aufträge (nur Web, experimentelle Einstellung). */
  hasRecurring: boolean;
  /** Kalender-Widget: die Person sieht „Termine“. */
  hasCalendar: boolean;
}

/** Namen der Widgets, wie sie im Kopf und in der Auswahl stehen. */
export const PROJECT_SIDEBAR_CARD_LABELS: Record<ProjectSidebarCard, string> = {
  workplace: 'Workplace',
  aktivitaet: 'Aktivität',
  austausch: 'Austausch',
  projektwissen: 'Anweisungen, Kontext, Rezepte',
  gedaechtnis: 'Gedächtnis',
  aufgaben: 'Aufgaben',
  kalender: 'Kalender',
  chats: 'Chats',
  wiederkehrend: 'Wiederkehrend',
  links: 'Links',
  mitglieder: 'Mitglieder',
  cloud: 'Cloud',
  anweisungen: 'Anweisungen',
  inhalte: 'Kontext',
  rezepte: 'Rezepte',
  notebooks: 'Notebooks',
};

/** Ein Satz je Widget für die Auswahl „Widget hinzufügen“. */
export const PROJECT_WIDGET_DESCRIPTIONS: Partial<Record<ProjectSidebarCard, string>> = {
  workplace: 'Gemeinsame Dokumente, Bilder und Videos',
  aktivitaet: 'Was im Projekt zuletzt passiert ist',
  austausch: 'Die neuesten Beiträge im Projekt',
  projektwissen: 'Was der Grünerator im Projekt weiß',
  aufgaben: 'Was im Board offen ist',
  kalender: 'Die nächsten Termine im Projekt',
  chats: 'Die letzten Chats im Projekt',
  wiederkehrend: 'Aufträge, die regelmäßig laufen',
  links: 'Die Links des Projekts',
  cloud: 'Verbundene Ordner und Dateien',
};

/** Die zwei Spalten der Projektseite: links breit, rechts schmal. */
export interface WidgetColumns {
  main: ProjectSidebarCard[];
  side: ProjectSidebarCard[];
}

export type WidgetColumn = keyof WidgetColumns;

/** Die Spalten und was es gibt, aber nicht auf der Seite steht (die Auswahl). */
export interface ProjectWidgetLayout extends WidgetColumns {
  removed: ProjectSidebarCard[];
}

/** Was je Person gespeichert ist (`group_memberships`). */
export interface SavedWidgetPrefs {
  order: readonly string[];
  hidden: readonly string[];
  main: readonly string[];
}

/** Standard ohne eigene Anordnung und ohne Vorgabe des Projekts. */
const BUILT_IN: WidgetColumns = {
  main: ['workplace', 'aktivitaet', 'austausch'],
  side: ['projektwissen', 'aufgaben', 'chats', 'links'],
};

/**
 * Dieses Widget lässt sich verschieben, aber nicht entfernen: darin stehen die
 * Mitglieder und „Einladen“.
 */
export const isFixedWidget = (card: ProjectSidebarCard): boolean => card === 'projektwissen';

/**
 * Welche Widgets es in diesem Projekt gibt. Mitglieder, Anweisungen, Kontext,
 * Rezepte und Notebooks sind keine eigenen Widgets: sie stehen zusammen in `projektwissen`.
 * Das Projekt-Gedächtnis steht nur in Einstellungen → Erinnerungen.
 * Die Kennungen bleiben (F0, gespeicherte Reihenfolgen).
 */
export function availableWidgets(a: WidgetAvailability): ProjectSidebarCard[] {
  const available: Record<ProjectSidebarCard, boolean> = {
    workplace: true,
    aktivitaet: true,
    austausch: a.hasAustausch,
    projektwissen: true,
    gedaechtnis: false,
    aufgaben: a.hasTasks && !a.isSystem,
    kalender: a.hasCalendar && !a.isSystem,
    chats: a.hasChats,
    wiederkehrend: a.hasRecurring && !a.isSystem,
    links: a.hasLinks,
    mitglieder: false,
    cloud: !a.isSystem,
    anweisungen: false,
    inhalte: false,
    rezepte: false,
    notebooks: false,
  };
  return (Object.keys(available) as ProjectSidebarCard[]).filter((c) => available[c]);
}

/** Hat die Person die Seite selbst eingerichtet? Jedes Speichern schreibt eine Reihenfolge. */
export const isWidgetLayoutCustomized = (saved: SavedWidgetPrefs): boolean =>
  saved.order.length > 0;

/**
 * Was wo steht: die eigene Anordnung der Person, sonst die Vorgabe des
 * Projekts, sonst der eingebaute Standard. Unbekannte Kennungen fallen heraus,
 * doppelte zählen einmal. Was es gibt, aber nirgends steht, liegt in der
 * Auswahl — ein neues Widget drängt sich niemandem auf. Ein festes
 * (`isFixedWidget`), das früher entfernt wurde, steht wieder oben rechts.
 */
export function resolveWidgetLayout(
  available: readonly ProjectSidebarCard[],
  saved: SavedWidgetPrefs,
  projectDefault?: { main: readonly string[]; side: readonly string[] } | null
): ProjectWidgetLayout {
  const taken = new Set<string>();
  const pick = (ids: readonly string[]) =>
    ids.flatMap((id) => {
      const card = available.find((c) => c === id);
      if (!card || taken.has(card)) return [];
      taken.add(card);
      return [card];
    });

  let columns: WidgetColumns;
  if (isWidgetLayoutCustomized(saved)) {
    const shown = saved.order.filter((id) => !saved.hidden.includes(id));
    // Vor der Widget-Seite gespeichert: Workplace, Projektwissen und Austausch waren
    // damals Reiter bzw. eine feste Karte, also nie abgewählt. Sie stehen dazu.
    const legacy = !saved.order.includes('workplace');
    const main = shown.filter((id) => saved.main.includes(id));
    const side = shown.filter((id) => !saved.main.includes(id));
    columns = {
      main: pick(legacy ? ['workplace', ...main, 'austausch'] : main),
      side: pick(legacy ? ['projektwissen', ...side] : side),
    };
  } else {
    // Ohne eigene Anordnung heißt „ausgeblendet“ nur etwas, wenn es nicht der
    // Spaltenstandard der Datenbank ist (die App blendet einzelne Karten aus).
    const chosenHidden = (id: string) =>
      saved.hidden.includes(id) && !(DEFAULT_HIDDEN_SIDEBAR_CARDS as string[]).includes(id);
    const base = projectDefault ?? BUILT_IN;
    // Umgekehrt: eine Karte, die der Spaltenstandard ausblendet, hier aber sichtbar
    // ist, wurde eingeblendet (der Server zeigt „Cloud“ nach dem ersten Verbinden).
    const unhidden = saved.hidden.includes('cloud') ? [] : ['cloud'];
    columns = {
      main: pick(base.main.filter((id) => !chosenHidden(id))),
      side: pick([...base.side.filter((id) => !chosenHidden(id)), ...unhidden]),
    };
  }
  columns.side.unshift(...pick(available.filter(isFixedWidget)));
  return { ...columns, removed: available.filter((c) => !taken.has(c)) };
}

/**
 * Was beim Speichern in die Zeile der Person kommt. Entfernte stehen hinten in
 * der Reihenfolge und unter `hiddenSidebarCards`; so ist die Reihenfolge nie
 * leer. Widgets, die es hier gerade nicht gibt, behalten ihren Zustand.
 */
export function widgetLayoutPrefs(
  layout: ProjectWidgetLayout,
  saved: SavedWidgetPrefs
): {
  widgetOrder: ProjectSidebarCard[];
  mainWidgets: ProjectSidebarCard[];
  hiddenSidebarCards: ProjectSidebarCard[];
} {
  const here = [...layout.main, ...layout.side, ...layout.removed];
  const elsewhere = (ids: readonly string[]) =>
    knownCards(ids).filter((id) => !here.includes(id) && saved.order.includes(id));
  return {
    widgetOrder: [...here, ...elsewhere(saved.order)],
    mainWidgets: [...layout.main, ...elsewhere(saved.main)],
    hiddenSidebarCards: [...layout.removed, ...elsewhere(saved.hidden)],
  };
}

/** Zurück zum Standard: leere Reihenfolge, sonst die Spaltenstandards der Datenbank. */
export const RESET_WIDGET_PREFS = {
  widgetOrder: [] as ProjectSidebarCard[],
  mainWidgets: [...DEFAULT_MAIN_WIDGETS],
  hiddenSidebarCards: [...DEFAULT_HIDDEN_SIDEBAR_CARDS],
};

/** Setzt ein Widget an eine Stelle einer Spalte (vorher raus, egal wo es war). */
export function placeWidget(
  layout: ProjectWidgetLayout,
  card: ProjectSidebarCard,
  column: WidgetColumn,
  index: number
): ProjectWidgetLayout {
  const without = (cards: ProjectSidebarCard[]) => cards.filter((c) => c !== card);
  const next = {
    main: without(layout.main),
    side: without(layout.side),
    removed: without(layout.removed),
  };
  const at = Math.max(0, Math.min(index, next[column].length));
  next[column] = [...next[column].slice(0, at), card, ...next[column].slice(at)];
  return next;
}

/**
 * Setzt ein Widget an eine Stelle der einen Liste auf dem Handy (erst die linke,
 * dann die rechte Spalte). Alle anderen behalten ihre Spalte; genau an der
 * Grenze behält auch das verschobene seine.
 */
export function placeWidgetInList(
  layout: ProjectWidgetLayout,
  card: ProjectSidebarCard,
  index: number
): ProjectWidgetLayout {
  const left = layout.main.filter((c) => c !== card).length;
  const main = index < left || (index === left && layout.main.includes(card));
  return placeWidget(layout, card, main ? 'main' : 'side', main ? index : index - left);
}

/** Nimmt ein Widget von der Seite; es liegt danach in der Auswahl. */
export function removeWidget(
  layout: ProjectWidgetLayout,
  card: ProjectSidebarCard
): ProjectWidgetLayout {
  return {
    main: layout.main.filter((c) => c !== card),
    side: layout.side.filter((c) => c !== card),
    removed: [...layout.removed.filter((c) => c !== card), card],
  };
}

/** Diese zeigen auf dem Handy Inhalt; alle anderen sind dort eine Zeile. */
const MOBILE_SECTIONS: readonly ProjectSidebarCard[] = [
  'workplace',
  'aktivitaet',
  'aufgaben',
  'kalender',
];
export const isMobileSection = (card: ProjectSidebarCard): boolean =>
  MOBILE_SECTIONS.includes(card);

/**
 * Die Widgets auf dem Handy (Browser und App): erst die linke, dann die rechte
 * Spalte; Zeilen, die aufeinander folgen, bilden zusammen eine Liste.
 */
export function mobileWidgetGroups(layout: WidgetColumns): ProjectSidebarCard[][] {
  const groups: ProjectSidebarCard[][] = [];
  for (const card of [...layout.main, ...layout.side]) {
    const last = groups.at(-1);
    if (last && !isMobileSection(card) && !isMobileSection(last[0]!)) last.push(card);
    else groups.push([card]);
  }
  return groups;
}

/** Kennungen, die dieser Client kennt (eine ältere API lehnt fremde mit 400 ab). */
function knownCards(ids: readonly string[]): ProjectSidebarCard[] {
  return ids.flatMap((id) => {
    const parsed = projectSidebarCardSchema.safeParse(id);
    return parsed.success ? [parsed.data] : [];
  });
}
