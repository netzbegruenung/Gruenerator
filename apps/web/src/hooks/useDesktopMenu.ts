import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { internalRoute } from '../features/desktop/components/DesktopTabsSync';
import { useDesktopTabNavigation } from '../features/desktop/hooks/useDesktopTabNavigation';
import { useSettingsDialogStore } from '../features/settings/settingsDialogStore';
import { useDesktopTabsStore } from '../stores/desktopTabsStore';
import { useDesktopUpdateStore } from '../stores/desktopUpdateStore';
import { checkForNewFrontend } from '../utils/desktopFrontendUpdater';
import { listenToDesktopMenu } from '../utils/desktopMenu';
import { getCurrentVersion, manualCheckForUpdates } from '../utils/desktopUpdater';
import { isDesktopApp } from '../utils/platform';
import { closeWindow } from '../utils/tauriWindow';

/** Wires the native desktop menu (Einstellungen…, Neuer Text, Zoom …) to the app. Needs the router. */
export function useDesktopMenu(): void {
  const navigate = useNavigate();
  const { closeTab } = useDesktopTabNavigation();

  useEffect(() => {
    if (!isDesktopApp()) return;

    let unlisten: (() => void) | null = null;
    let cancelled = false;

    void listenToDesktopMenu({
      newChat: () => void navigate('/chat'),
      closeTabOrWindow: async () => {
        const { activeTabId } = useDesktopTabsStore.getState();
        if (activeTabId) closeTab(activeTabId);
        else await closeWindow();
      },
      openSettings: () => useSettingsDialogStore.getState().openSettings(),
      reload: () => window.location.reload(),
      setZoom: async (scale) => {
        const { getCurrentWebview } = await import('@tauri-apps/api/webview');
        await getCurrentWebview().setZoom(scale);
      },
      openUrl: async (url) => {
        const route = internalRoute(url);
        if (route !== null) {
          void navigate(route);
          return;
        }
        const { openUrl } = await import('@tauri-apps/plugin-opener');
        await openUrl(url);
      },
      showAbout: async () => {
        toast(`Grünerator ${await getCurrentVersion()}`);
      },
      checkForUpdates: async () => {
        await manualCheckForUpdates();
        const hasNewFrontend = await checkForNewFrontend();
        if (hasNewFrontend) useDesktopUpdateStore.getState().setNewFrontendReady(true);
        // Only an available update or an error shows the update banner; say so when there is nothing to do.
        if (!hasNewFrontend && useDesktopUpdateStore.getState().status === 'up-to-date') {
          toast('Grünerator ist auf dem neuesten Stand.');
        }
      },
    }).then((stop) => {
      if (cancelled) stop();
      else unlisten = stop;
    });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [navigate, closeTab]);
}
