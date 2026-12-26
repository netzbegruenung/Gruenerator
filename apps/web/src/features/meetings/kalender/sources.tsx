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
  /** A `--calendar-*` token of index.css. */
  color: string;
  unavailable: string;
}

export const SOURCES: Record<CalendarSource, SourceMeta> = {
  recording: {
    name: 'Aufnahme',
    filterLabel: 'Aufnahmen',
    Icon: PiMicrophone,
    color: 'var(--calendar-recording)',
    unavailable: 'Aufnahmen sind gerade nicht lesbar. Sie fehlen hier.',
  },
  poll: {
    name: 'Terminumfrage',
    filterLabel: 'Umfragen',
    Icon: PiCalendarCheck,
    color: 'var(--calendar-poll)',
    unavailable: 'Terminumfragen sind gerade nicht lesbar. Sie fehlen hier.',
  },
  card: {
    name: 'Aufgabe',
    filterLabel: 'Aufgaben',
    Icon: PiCheckSquare,
    color: 'var(--calendar-card)',
    unavailable: 'Aufgaben sind gerade nicht vollständig lesbar. Einige fehlen vielleicht.',
  },
  'google-calendar': {
    name: 'Google Kalender',
    filterLabel: 'Google',
    Icon: PiGoogleLogo,
    color: 'var(--calendar-google)',
    unavailable: 'Google Kalender ist gerade nicht lesbar. Termine von dort fehlen.',
  },
  'microsoft-calendar': {
    name: 'Outlook',
    filterLabel: 'Outlook',
    Icon: PiMicrosoftOutlookLogo,
    color: 'var(--calendar-microsoft)',
    unavailable: 'Outlook ist gerade nicht lesbar. Termine von dort fehlen.',
  },
};

export const SOURCE_IDS = calendarSourceSchema.options;
