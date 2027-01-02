import { CALENDAR_SOURCE_TEXT, entryTimeLabel } from '@gruenerator/shared/utils';
import { useRouter } from 'expo-router';

import { actionUrlToRoute } from '../../utils/actionUrl';

import { type ShownEntry } from './calendarChoice';
import { type EntryKind } from './KindBadge';
import { OverviewLine, OverviewRow } from './OverviewList';

/** An installed app meets newer servers, with sources it has never heard of. */
export const sourceText = (source: string): { name: string; unavailable: string } =>
  (CALENDAR_SOURCE_TEXT as Partial<Record<string, { name: string; unavailable: string }>>)[
    source
  ] ?? {
    name: 'Kalender',
    unavailable: 'Ein Kalender ist gerade nicht lesbar. Termine von dort fehlen.',
  };

/** One entry of the calendar; an external one has nothing to open. `kind`: among other kinds. */
export function CalendarEntryRow({ entry, kind }: { entry: ShownEntry; kind?: EntryKind }) {
  const router = useRouter();
  const { title, path } = entry;
  const time = entryTimeLabel(entry);
  const { calendarName, color } = entry;
  const sourceName = sourceText(entry.source).name;
  // „Termin · Vorstand“: a subscribed calendar's kind says no more than its name.
  const name =
    calendarName === null
      ? sourceName
      : entry.source === 'subscription'
        ? calendarName
        : `${sourceName} · ${calendarName}`;
  return (
    <OverviewRow
      title={title}
      marker={color}
      kind={kind}
      isMixed
      accessibilityLabel={kind ? undefined : `${title}, ${time}, ${name}`}
      onPress={path === null ? undefined : () => router.push(actionUrlToRoute(path))}
    >
      <OverviewLine>{`${time} · ${name}`}</OverviewLine>
    </OverviewRow>
  );
}
