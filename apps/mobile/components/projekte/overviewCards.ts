import {
  DEFAULT_HIDDEN_SIDEBAR_CARDS,
  DEFAULT_MAIN_WIDGETS,
  type ProjectSidebarCard,
} from '@gruenerator/contracts';
import { availableWidgets, splitWidgetLayout } from '@gruenerator/shared/groups';

/** Karten, die die App zeigt; `gedaechtnis` und `aufgaben` haben hier keine. */
export const MOBILE_CARDS: ReadonlySet<ProjectSidebarCard> = new Set([
  'aktivitaet',
  'wiederkehrend',
  'cloud',
  'links',
  'mitglieder',
  // Kein 'chats': die Chat-Liste steht schon unter dem Composer.
]);

/**
 * Welche Karten die Übersicht in welcher Reihenfolge zeigt: die Sicht der Person
 * (Reihenfolge, Ausgeblendetes, Hauptspalte) wie im Web, geschnitten mit dem,
 * was die App kann. `null` heißt „Feld fehlt“ (alter Server): dann gelten die
 * Standardwerte.
 */
export function overviewCards(input: {
  isSystem: boolean;
  isTeam: boolean;
  hasChats: boolean;
  hasLinks: boolean;
  order: readonly string[] | null;
  hidden: readonly string[] | null;
  main: readonly string[] | null;
}): ProjectSidebarCard[] {
  const layout = splitWidgetLayout(
    availableWidgets({
      isSystem: input.isSystem,
      isTeam: input.isTeam,
      hasChats: input.hasChats,
      hasLinks: input.hasLinks,
    }),
    {
      order: input.order ?? [],
      hidden: input.hidden ?? DEFAULT_HIDDEN_SIDEBAR_CARDS,
      main: input.main ?? DEFAULT_MAIN_WIDGETS,
    }
  );
  return [...layout.main, ...layout.side].filter(
    (card) => !layout.hidden.includes(card) && MOBILE_CARDS.has(card)
  );
}
