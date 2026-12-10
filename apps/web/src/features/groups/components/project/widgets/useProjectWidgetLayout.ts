import {
  DEFAULT_HIDDEN_SIDEBAR_CARDS,
  DEFAULT_MAIN_WIDGETS,
  type ProjectSidebarCard,
} from '@gruenerator/contracts';
import {
  isWidgetLayoutCustomized,
  type ProjectWidgetLayout,
  splitWidgetLayout,
  widgetLayoutPrefs,
} from '@gruenerator/shared/groups';
import { useCallback } from 'react';

import { useSetGroupViewPrefs } from '../../../hooks/useGroups';

interface WidgetLayoutInput {
  groupId: string;
  /** Was es im Projekt gibt (`availableWidgets`). */
  available: readonly ProjectSidebarCard[];
  /** Gespeichert je Person; ohne Mitgliedschaft gilt der Standard neuer Mitglieder. */
  savedHidden: readonly string[] | undefined;
  savedOrder: readonly string[] | undefined;
  savedMain: readonly string[] | undefined;
  onErrorMessage: ((msg: string) => void) | undefined;
}

/** Welche Widgets eine Person wo sieht, in ihrer Reihenfolge — und wie sie das ändert. */
export function useProjectWidgetLayout({
  groupId,
  available,
  savedHidden,
  savedOrder,
  savedMain,
  onErrorMessage,
}: WidgetLayoutInput) {
  const hidden = savedHidden ?? DEFAULT_HIDDEN_SIDEBAR_CARDS;
  const order = savedOrder ?? [];
  const main = savedMain ?? DEFAULT_MAIN_WIDGETS;
  const setViewPrefs = useSetGroupViewPrefs(groupId);
  const failed = useCallback(
    (err: Error) =>
      onErrorMessage?.(err.message || 'Die Widgets konnten nicht gespeichert werden.'),
    [onErrorMessage]
  );

  const layout = splitWidgetLayout(available, { order, hidden, main });
  const shown = (c: ProjectSidebarCard) => !layout.hidden.includes(c);

  const save = (next: ProjectWidgetLayout) =>
    setViewPrefs.mutate(widgetLayoutPrefs(next, hidden, available), { onError: failed });
  const reset = isWidgetLayoutCustomized(order, hidden, main)
    ? () =>
        setViewPrefs.mutate(
          {
            widgetOrder: [],
            mainWidgets: [...DEFAULT_MAIN_WIDGETS],
            hiddenSidebarCards: [...DEFAULT_HIDDEN_SIDEBAR_CARDS],
          },
          { onError: failed }
        )
    : null;

  return {
    layout,
    mainCards: layout.main.filter(shown),
    sideCards: layout.side.filter(shown),
    save,
    reset,
  };
}
