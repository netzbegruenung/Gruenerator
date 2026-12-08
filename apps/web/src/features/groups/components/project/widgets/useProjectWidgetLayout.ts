import { DEFAULT_HIDDEN_SIDEBAR_CARDS, type ProjectSidebarCard } from '@gruenerator/contracts';
import { useCallback, useMemo } from 'react';

import { useSetGroupViewPrefs } from '../../../hooks/useGroups';

import { type ProjectWidgetLayout } from './ProjectWidgetsPane';
import { isWidgetLayoutCustomized, orderWidgets, widgetLayoutPrefs } from './widgetLayout';

interface WidgetLayoutInput {
  groupId: string;
  /** Was es im Projekt gibt (`availableWidgets`). */
  available: readonly ProjectSidebarCard[];
  /** Gespeichert je Person; ohne Mitgliedschaft gilt der Standard neuer Mitglieder. */
  savedHidden: readonly string[] | undefined;
  savedOrder: readonly string[] | undefined;
  onSuccessMessage: ((msg: string) => void) | undefined;
  onErrorMessage: ((msg: string) => void) | undefined;
}

/** Welche Widgets eine Person sieht, in ihrer Reihenfolge — und wie sie das ändert. */
export function useProjectWidgetLayout({
  groupId,
  available,
  savedHidden,
  savedOrder,
  onSuccessMessage,
  onErrorMessage,
}: WidgetLayoutInput) {
  const hidden = savedHidden ?? DEFAULT_HIDDEN_SIDEBAR_CARDS;
  const order = useMemo(() => savedOrder ?? [], [savedOrder]);
  const setViewPrefs = useSetGroupViewPrefs(groupId);
  const failed = useCallback(
    (err: Error) =>
      onErrorMessage?.(err.message || 'Die Widgets konnten nicht gespeichert werden.'),
    [onErrorMessage]
  );

  const ordered = orderWidgets(available, order);
  const visibleCards = ordered.filter((c) => !hidden.includes(c));
  const hiddenCards = ordered.filter((c) => hidden.includes(c));

  const hide = useCallback(
    (card: ProjectSidebarCard) =>
      setViewPrefs.mutate(
        {
          hiddenSidebarCards: [...(hidden.filter((c) => c !== card) as ProjectSidebarCard[]), card],
        },
        {
          onSuccess: () =>
            onSuccessMessage?.('Widget ausgeblendet. Im Reiter „Widgets“ holst du es zurück.'),
          onError: failed,
        }
      ),
    [setViewPrefs, hidden, onSuccessMessage, failed]
  );
  const save = (layout: ProjectWidgetLayout) =>
    setViewPrefs.mutate(widgetLayoutPrefs(layout, hidden, available), { onError: failed });
  const reset = isWidgetLayoutCustomized(order, hidden)
    ? () =>
        setViewPrefs.mutate(
          { widgetOrder: [], hiddenSidebarCards: [...DEFAULT_HIDDEN_SIDEBAR_CARDS] },
          { onError: failed }
        )
    : null;

  return { visibleCards, hiddenCards, hide, save, reset };
}
