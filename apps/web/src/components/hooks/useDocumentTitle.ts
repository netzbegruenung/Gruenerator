import { useEffect } from 'react';

import { contentTabId, useDesktopTabsStore } from '../../stores/desktopTabsStore';

export function useDocumentTitle(title: string | null | undefined): void {
  useEffect(() => {
    if (!title) return;
    const previous = document.title;
    document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);

  // The desktop app names the content's tab after it; on the web there is never a tab to name.
  useEffect(() => {
    const tabId = contentTabId(window.location.pathname);
    if (title && tabId) useDesktopTabsStore.getState().setTabTitle(tabId, title);
  }, [title]);
}
