import {
  DEFAULT_HIDDEN_SIDEBAR_CARDS,
  DEFAULT_MAIN_WIDGETS,
  type ProjectSidebarCard,
} from '@gruenerator/contracts';
import {
  availableWidgets,
  mobileWidgetGroups,
  resolveWidgetLayout,
  type WidgetAvailability,
} from '@gruenerator/shared/groups';

/**
 * Was die Übersicht zeigt: die Anordnung der Person, sonst die des Projekts —
 * dieselbe Regel wie im Web. Anpassen lässt sie sich nur dort. `null` heißt
 * „Feld fehlt“ (alter Server): dann gelten die Standardwerte.
 */
export function projectWidgetGroups(
  availability: WidgetAvailability,
  saved: {
    order: readonly string[] | null;
    hidden: readonly string[] | null;
    main: readonly string[] | null;
  },
  projectDefault: { main: readonly string[]; side: readonly string[] } | null
): ProjectSidebarCard[][] {
  return mobileWidgetGroups(
    resolveWidgetLayout(
      availableWidgets(availability),
      {
        order: saved.order ?? [],
        hidden: saved.hidden ?? DEFAULT_HIDDEN_SIDEBAR_CARDS,
        main: saved.main ?? DEFAULT_MAIN_WIDGETS,
      },
      projectDefault
    )
  );
}
