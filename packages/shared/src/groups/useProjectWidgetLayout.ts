import {
  DEFAULT_HIDDEN_SIDEBAR_CARDS,
  DEFAULT_MAIN_WIDGETS,
  type ProjectSidebarCard,
} from '@gruenerator/contracts';
import { useRef, useState } from 'react';

import { useSetGroupViewPrefs } from './useGroups.js';
import {
  isWidgetLayoutCustomized,
  type ProjectWidgetLayout,
  RESET_WIDGET_PREFS,
  resolveWidgetLayout,
  type SavedWidgetPrefs,
  widgetLayoutPrefs,
} from './widgetLayout.js';

const NOTHING_SAVED: SavedWidgetPrefs = {
  order: RESET_WIDGET_PREFS.widgetOrder,
  hidden: RESET_WIDGET_PREFS.hiddenSidebarCards,
  main: RESET_WIDGET_PREFS.mainWidgets,
};

interface WidgetLayoutInput {
  groupId: string;
  /** Was es im Projekt gibt (`availableWidgets`). */
  available: readonly ProjectSidebarCard[];
  /** Gespeichert je Person; ohne Mitgliedschaft gilt der Standard. */
  savedHidden: readonly string[] | undefined;
  savedOrder: readonly string[] | undefined;
  savedMain: readonly string[] | undefined;
  /** Vorgabe der Projekt-Admins für alle ohne eigene Anordnung. */
  projectDefault: { main: readonly string[]; side: readonly string[] } | null | undefined;
  onErrorMessage: ((msg: string) => void) | undefined;
}

/**
 * Welche Widgets eine Person wo sieht und wie sie das ändert (sofort sichtbar,
 * dann gespeichert). Web und App.
 */
export function useProjectWidgetLayout({
  groupId,
  available,
  savedHidden,
  savedOrder,
  savedMain,
  projectDefault,
  onErrorMessage,
}: WidgetLayoutInput) {
  const saved: SavedWidgetPrefs = {
    order: savedOrder ?? [],
    hidden: savedHidden ?? DEFAULT_HIDDEN_SIDEBAR_CARDS,
    main: savedMain ?? DEFAULT_MAIN_WIDGETS,
  };
  const { mutateAsync } = useSetGroupViewPrefs(groupId);
  // Solange etwas gespeichert wird, gilt der letzte Stand der Person: der Cache
  // springt sonst zurück, wenn von zwei schnellen Änderungen die erste scheitert.
  const [draft, setDraft] = useState<ProjectWidgetLayout | null>(null);
  const pending = useRef(0);

  const write = async (next: ProjectWidgetLayout, prefs: Parameters<typeof mutateAsync>[0]) => {
    setDraft(next);
    pending.current += 1;
    try {
      await mutateAsync(prefs);
    } catch (err) {
      onErrorMessage?.(
        (err instanceof Error && err.message) || 'Die Widgets konnten nicht gespeichert werden.'
      );
    } finally {
      pending.current -= 1;
      if (pending.current === 0) setDraft(null);
    }
  };

  return {
    layout: draft ?? resolveWidgetLayout(available, saved, projectDefault),
    save: (next: ProjectWidgetLayout) => void write(next, widgetLayoutPrefs(next, saved)),
    /** null: nichts angepasst, also nichts zurückzusetzen. */
    reset: isWidgetLayoutCustomized(saved)
      ? () =>
          void write(
            resolveWidgetLayout(available, NOTHING_SAVED, projectDefault),
            RESET_WIDGET_PREFS
          )
      : null,
  };
}
