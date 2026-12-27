import { type CalendarEntry, type CalendarSource } from '@gruenerator/contracts';
import { CALENDAR_SOURCE_TEXT, entryTimeLabel } from '@gruenerator/shared/utils';
import { useRouter } from 'expo-router';

import { actionUrlToRoute } from '../../utils/actionUrl';

import { OverviewLine, OverviewRow } from './OverviewList';

/** An installed app meets newer servers, with sources it has never heard of. */
export const sourceText = (source: string): { name: string; unavailable: string } =>
  (CALENDAR_SOURCE_TEXT as Partial<Record<string, { name: string; unavailable: string }>>)[
    source
  ] ?? {
    name: 'Kalender',
    unavailable: 'Ein Kalender ist gerade nicht lesbar. Termine von dort fehlen.',
  };

// The kind colours of web (`--calendar-*`): one value for both themes, 3:1 on either page.
const SOURCE_COLOR: Record<CalendarSource, string> = {
  recording: '#3d7a62',
  poll: '#7a64ae',
  card: '#94671c',
  event: '#8a6355',
  'google-calendar': '#3b70b0',
  'microsoft-calendar': '#ac5269',
  subscription: '#636d7c',
};

export const sourceColor = (source: string): string =>
  (SOURCE_COLOR as Partial<Record<string, string>>)[source] ?? SOURCE_COLOR.subscription;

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
