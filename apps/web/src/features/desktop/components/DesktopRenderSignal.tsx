import { useEffect } from 'react';

import { isDesktopApp } from '../../../utils/platform';

/**
 * Tells the desktop shell that the app has rendered, so it can show its window
 * (`app_rendered` in apps/desktop/src-tauri/src/lib.rs). An effect rather than
 * `requestAnimationFrame`: WebKit does not run animation frames while the window
 * is still hidden. Mounted next to the app, not inside it, so the signal is also
 * sent when the error page is what rendered.
 */
export function DesktopRenderSignal() {
  useEffect(() => {
    if (!isDesktopApp()) return;
    void import('@tauri-apps/api/core')
      .then(({ invoke }) => invoke('app_rendered'))
      .catch(console.error);
  }, []);
  return null;
}
