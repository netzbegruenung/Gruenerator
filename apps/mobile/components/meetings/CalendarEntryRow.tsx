import { type CalendarEntry, type CalendarSource } from '@gruenerator/contracts';
import { entryTimeLabel } from '@gruenerator/shared/utils';
import { useRouter } from 'expo-router';

import { actionUrlToRoute } from '../../utils/actionUrl';

import { OverviewLine, OverviewRow } from './OverviewList';

interface SourceText {
  name: string;
  unavailable: string;
}

const SOURCES: Record<CalendarSource, SourceText> = {
  recording: {
    name: 'Aufnahme',
    unavailable: 'Aufnahmen sind gerade nicht lesbar. Sie fehlen hier.',
  },
  poll: {
    name: 'Terminumfrage',
    unavailable: 'Terminumfragen sind gerade nicht lesbar. Sie fehlen hier.',
  },
  card: {
    name: 'Aufgabe',
    unavailable: 'Aufgaben sind gerade nicht vollständig lesbar. Einige fehlen vielleicht.',
  },
  event: {
    name: 'Termin',
    unavailable: 'Termine sind gerade nicht vollständig lesbar. Einige fehlen vielleicht.',
  },
  'google-calendar': {
    name: 'Google Kalender',
    unavailable: 'Google Kalender ist gerade nicht lesbar. Termine von dort fehlen.',
  },
  'microsoft-calendar': {
    name: 'Outlook',
    unavailable: 'Outlook ist gerade nicht lesbar. Termine von dort fehlen.',
  },
  subscription: {
    name: 'Abonnierter Kalender',
    unavailable:
      'Ein abonnierter Kalender ist gerade nicht vollständig lesbar. Einige Termine fehlen vielleicht.',
  },
};

/** An installed app meets newer servers, with sources it has never heard of. */
export const sourceText = (source: string): SourceText =>
  (SOURCES as Partial<Record<string, SourceText>>)[source] ?? {
    name: 'Kalender',
    unavailable: 'Ein Kalender ist gerade nicht lesbar. Termine von dort fehlen.',
  };

/** One entry of the calendar; an external one has nothing to open. */
export function CalendarEntryRow({ entry }: { entry: CalendarEntry }) {
  const router = useRouter();
  const { title, path } = entry;
  const time = entryTimeLabel(entry);
  const { name } = sourceText(entry.source);
  return (
    <OverviewRow
      title={title}
      accessibilityLabel={`${title}, ${time}, ${name}`}
      onPress={path === null ? undefined : () => router.push(actionUrlToRoute(path))}
    >
      <OverviewLine>{`${time} · ${name}`}</OverviewLine>
    </OverviewRow>
  );
}
