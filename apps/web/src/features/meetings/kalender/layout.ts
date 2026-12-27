import { useIsBreakpoint, useMediaQuery } from '@gruenerator/shared/hooks';

/** `desktop` is from 1280 px on; below it the calendar has a surface of its own. */
export interface CalendarLayout {
  kind: 'phone' | 'tablet' | 'desktop';
  isPortrait: boolean;
}

export function useCalendarLayout(): CalendarLayout {
  const isPhone = useIsBreakpoint('max', 768);
  const isDesktop = useIsBreakpoint('min', 1280);
  const isPortrait = useMediaQuery('(orientation: portrait)');
  return { kind: isPhone ? 'phone' : isDesktop ? 'desktop' : 'tablet', isPortrait };
}
