import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type CalendarSource, type CalendarView } from '@gruenerator/contracts';
import { CALENDAR_SOURCE_TEXT } from '@gruenerator/shared/utils';
import { type ComponentType } from 'react';
import {
  PiCalendarBlank,
  PiCalendarDots,
  PiCheckSquare,
  PiGoogleLogo,
  PiMicrosoftOutlookLogo,
  PiRss,
  PiWaveform,
} from 'react-icons/pi';

import { useMayUseTool } from '../../../config/adminToolsGate';

interface SourceMeta {
  /** What one entry is, said before its title. */
  name: string;
  filterLabel: string;
  /** Which part of the sidebar lists it. */
  group: 'own' | 'connected' | 'subscribed';
  Icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  unavailable: string;
}

/** The order of the sidebar. */
export const SOURCES: Record<CalendarSource, SourceMeta> = {
  event: {
    ...CALENDAR_SOURCE_TEXT.event,
    filterLabel: 'Termine',
    group: 'own',
    Icon: PiCalendarBlank,
  },
  recording: {
    ...CALENDAR_SOURCE_TEXT.recording,
    filterLabel: 'Aufnahmen',
    group: 'own',
    Icon: PiWaveform,
  },
  poll: {
    ...CALENDAR_SOURCE_TEXT.poll,
    filterLabel: SCHEDULE_POLL_COPY.plural,
    group: 'own',
    Icon: PiCalendarDots,
  },
  card: {
    ...CALENDAR_SOURCE_TEXT.card,
    filterLabel: 'Aufgaben',
    group: 'own',
    Icon: PiCheckSquare,
  },
  'google-calendar': {
    ...CALENDAR_SOURCE_TEXT['google-calendar'],
    filterLabel: 'Google',
    group: 'connected',
    Icon: PiGoogleLogo,
  },
  'microsoft-calendar': {
    ...CALENDAR_SOURCE_TEXT['microsoft-calendar'],
    filterLabel: 'Outlook',
    group: 'connected',
    Icon: PiMicrosoftOutlookLogo,
  },
  subscription: {
    ...CALENDAR_SOURCE_TEXT.subscription,
    filterLabel: 'Abonnierte Kalender',
    group: 'subscribed',
    Icon: PiRss,
  },
};

const sourcesOf = (group: SourceMeta['group']): CalendarSource[] =>
  (Object.keys(SOURCES) as CalendarSource[]).filter((source) => SOURCES[source].group === group);

export const OWN_SOURCES = sourcesOf('own');
/** Recordings only for whoever may use meetings; the API leaves them out as well. */
export const useMayReadSource = (): ((source: CalendarSource) => boolean) => {
  const mayUseMeetings = useMayUseTool('meetings');
  return (source) => source !== 'recording' || mayUseMeetings;
};
const CONNECTED_SOURCES = sourcesOf('connected');
/** One calendar per kind, in the order of the sidebar; subscribed ones are listed by name. */
export const SOURCE_IDS: CalendarSource[] = [...OWN_SOURCES, ...CONNECTED_SOURCES];

/** The calendars the sidebar lists, the own and the connected ones. */
export function listedSources(
  view: CalendarView | null,
  connected: CalendarView['connected']
): { own: CalendarSource[]; external: CalendarSource[] } {
  return {
    own: OWN_SOURCES,
    // One that cannot be read may well be connected, so it stays in the list.
    external: CONNECTED_SOURCES.filter(
      (source) =>
        connected?.some((provider) => provider === source) || view?.unavailable.includes(source)
    ),
  };
}
