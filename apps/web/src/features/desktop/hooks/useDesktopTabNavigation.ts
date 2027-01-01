import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

import { useDesktopTabsStore } from '../../../stores/desktopTabsStore';

/** Editors commit an open text on blur; a menu shortcut or a script moves on without one. */
function commitOpenInput() {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

/** Switching and closing tabs of the desktop app. The router then updates the store. */
export function useDesktopTabNavigation() {
  const navigate = useNavigate();

  const openTab = useCallback(
    (id: string) => {
      const { tabs, activeTabId } = useDesktopTabsStore.getState();
      if (id === activeTabId) return;
      const route = tabs.find((tab) => tab.id === id)?.route;
      if (route) void navigate(route);
    },
    [navigate]
  );

  const closeTab = useCallback(
    (id: string) => {
      commitOpenInput();
      const next = useDesktopTabsStore.getState().closeTab(id);
      // In place of the closed tab's entry, so going back does not reopen it.
      if (next !== null) void navigate(next, { replace: true });
    },
    [navigate]
  );

  return { openTab, closeTab };
}
