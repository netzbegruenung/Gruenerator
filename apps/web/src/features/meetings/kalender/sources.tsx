import { calendarSourceSchema, type CalendarSource } from '@gruenerator/contracts';
import { type ComponentType } from 'react';
import {
  PiCalendarCheck,
  PiCheckSquare,
  PiGoogleLogo,
  PiMicrophone,
  PiMicrosoftOutlookLogo,
} from 'react-icons/pi';

interface SourceMeta {
  /** What one entry is, said before its title. */
  name: string;
  filterLabel: string;
  Icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  /** Carries white text in both themes, so it has to be a fixed, dark step (at least 4.5:1). */
  color: string;
  unavailable: string;
}

export const SOURCES: Record<CalendarSource, SourceMeta> = {
  recording: {
    name: 'Aufnahme',
    filterLabel: 'Aufnahmen',
    Icon: PiMicrophone,
    color: 'var(--primary-600)',
    unavailable: 'Aufnahmen sind gerade nicht lesbar. Sie fehlen hier.',
  },
  poll: {
    name: 'Terminumfrage',
    filterLabel: 'Umfragen',
    Icon: PiCalendarCheck,
    color: 'var(--secondary-700)',
    unavailable: 'Terminumfragen sind gerade nicht lesbar. Sie fehlen hier.',
  },
  card: {
    name: 'Aufgabe',
    filterLabel: 'Aufgaben',
    Icon: PiCheckSquare,
    color: 'var(--grey-700)',
    unavailable: 'Aufgaben sind gerade nicht vollständig lesbar. Einige fehlen vielleicht.',
  },
  'google-calendar': {
    name: 'Google Kalender',
    filterLabel: 'Google',
    Icon: PiGoogleLogo,
    color: 'var(--primary-800)',
    unavailable: 'Google Kalender ist gerade nicht lesbar. Termine von dort fehlen.',
  },
  'microsoft-calendar': {
    name: 'Outlook',
    filterLabel: 'Outlook',
    Icon: PiMicrosoftOutlookLogo,
    color: 'var(--secondary-800)',
    unavailable: 'Outlook ist gerade nicht lesbar. Termine von dort fehlen.',
  },
};

export const SOURCE_IDS = calendarSourceSchema.options;
