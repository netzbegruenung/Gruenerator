import { type CalendarSource, type CalendarView } from '@gruenerator/contracts';
import { type ComponentType } from 'react';
import {
  PiCalendarBlank,
  PiCalendarCheck,
  PiCheckSquare,
  PiGoogleLogo,
  PiMicrophone,
  PiMicrosoftOutlookLogo,
  PiRss,
} from 'react-icons/pi';

interface SourceMeta {
  /** What one entry is, said before its title. */
  name: string;
  filterLabel: string;
  Icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  unavailable: string;
}

export const SOURCES: Record<CalendarSource, SourceMeta> = {
  recording: {
    name: 'Aufnahme',
    filterLabel: 'Aufnahmen',
    Icon: PiMicrophone,
    unavailable: 'Aufnahmen sind gerade nicht lesbar. Sie fehlen hier.',
  },
  poll: {
    name: 'Terminumfrage',
    filterLabel: 'Umfragen',
    Icon: PiCalendarCheck,
    unavailable: 'Terminumfragen sind gerade nicht lesbar. Sie fehlen hier.',
  },
  card: {
    name: 'Aufgabe',
    filterLabel: 'Aufgaben',
    Icon: PiCheckSquare,
    unavailable: 'Aufgaben sind gerade nicht vollständig lesbar. Einige fehlen vielleicht.',
  },
  event: {
    name: 'Termin',
    filterLabel: 'Termine',
    Icon: PiCalendarBlank,
    unavailable: 'Termine sind gerade nicht vollständig lesbar. Einige fehlen vielleicht.',
  },
  'google-calendar': {
    name: 'Google Kalender',
    filterLabel: 'Google',
    Icon: PiGoogleLogo,
    unavailable: 'Google Kalender ist gerade nicht lesbar. Termine von dort fehlen.',
  },
  'microsoft-calendar': {
    name: 'Outlook',
    filterLabel: 'Outlook',
    Icon: PiMicrosoftOutlookLogo,
    unavailable: 'Outlook ist gerade nicht lesbar. Termine von dort fehlen.',
  },
  subscription: {
    name: 'Abonnierter Kalender',
    filterLabel: 'Abonnierte Kalender',
    Icon: PiRss,
    unavailable:
      'Ein abonnierter Kalender ist gerade nicht vollständig lesbar. Einige Termine fehlen vielleicht.',
  },
};

export const OWN_SOURCES: CalendarSource[] = ['recording', 'poll', 'card', 'event'];
const CONNECTED_SOURCES: CalendarSource[] = ['google-calendar', 'microsoft-calendar'];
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
