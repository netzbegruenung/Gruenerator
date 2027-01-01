import { useEffect, useState } from 'react';

import { isMacDesktop } from '../../../utils/platform';
import { getSafeCurrentWindow } from '../../../utils/tauriWindow';

/** Whether macOS draws its window buttons over the page's top left corner: not in full screen. */
export function useTrafficLights(): boolean {
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    if (!isMacDesktop()) return;
    let active = true;
    let unlisten: (() => void) | null = null;

    const watch = async () => {
      const win = await getSafeCurrentWindow();
      if (!win || !active) return;
      const update = async () => {
        const next = await win.isFullscreen();
        if (active) setFullscreen(next);
      };
      // Entering and leaving full screen both end with a resize.
      const stop = await win.onResized(() => void update());
      if (!active) return stop();
      unlisten = stop;
      await update();
    };
    void watch();

    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  return isMacDesktop() && !fullscreen;
}
