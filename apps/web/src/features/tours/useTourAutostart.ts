import { useEffect, useRef } from 'react';

import { IS_GRUENERATOR } from '../../config/product';

import { isTourDone, type TourId } from './tourState';

// Auto-start a tour once when its surface is ready. The tour module loads
// lazily inside `start` so returning users never pay for driver.js. Small
// screens stay manual (popover layout + hidden sidebar) unless the tour is
// built for them (`smallScreens`).
export function useTourAutostart(
  id: TourId,
  enabled: boolean,
  start: () => void,
  { smallScreens = false }: { smallScreens?: boolean } = {}
): void {
  const startRef = useRef(start);
  useEffect(() => {
    startRef.current = start;
  });

  useEffect(() => {
    // The tours walk through the Grünerator's surfaces and name it.
    if (!IS_GRUENERATOR || !enabled || isTourDone(id)) return;
    // Komplement von Tailwinds `md:`, plus eine Höhengrenze — das quer
    // gehaltene Telefon ist breit genug und hat trotzdem keinen Platz.
    if (!smallScreens && window.matchMedia('(width < 48rem), (height < 34rem)').matches) return;

    const timer = setTimeout(() => startRef.current(), 1200);
    return () => clearTimeout(timer);
  }, [id, enabled, smallScreens]);
}
