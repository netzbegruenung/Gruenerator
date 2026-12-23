import { useEffect } from 'react';

import { startFrontendUpdates } from '../../../utils/desktopFrontendUpdater';

/**
 * Mounted inside the error boundary, next to the app: if the app crashes while
 * rendering, this never runs, and the desktop shell drops the downloaded frontend
 * at the next start.
 */
export function FrontendReadySignal() {
  useEffect(() => {
    void startFrontendUpdates();
  }, []);
  return null;
}
