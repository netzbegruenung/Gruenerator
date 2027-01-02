import { useUserGroups } from '@gruenerator/shared/groups';
import { agendaDays, entryTimeLabel, formatPollDay } from '@gruenerator/shared/utils';
import { useRouter } from 'expo-router';

import { Cards, Note } from '../common/CardSection';

import { OverviewCard, OverviewLine, OverviewRow } from './OverviewList';
import { useUpcomingEntries } from './useCalendar';

/** Each one asks for its entries, so not all of them at once. */
const SHOWN = 8;

/** One calendar to open, with what comes next in it. */
function CalendarCard({
  name,
  groupId,
  onPress,
}: {
  name: string;
  groupId: string | null;
  onPress: () => void;
}) {
  const { entries, today, notices, isPending, dateLocale } = useUpcomingEntries(groupId);
  const first = agendaDays(entries, today)[0];
  const next = first?.entries[0];
  const line = isPending
    ? 'Wird geladen …'
    : first && next
      ? [
          first.day === today ? 'Heute' : formatPollDay(first.day, dateLocale, 'short'),
          ...(next.allDay ? [] : [entryTimeLabel(next).split('–')[0]]),
          next.title,
        ].join(' · ')
      : // With something missing, nobody can say that there is nothing.
        (notices[0] ?? 'Keine Termine in den nächsten sechs Wochen');
  return (
    <OverviewCard>
      <OverviewRow title={name} onPress={onPress}>
        <OverviewLine lines={1}>{line}</OverviewLine>
      </OverviewRow>
    </OverviewCard>
  );
}

/** The calendars on the Termine tab, as on web: the own one first, then the projects. */
export function CalendarChoices() {
  const router = useRouter();
  const { data, isError } = useUserGroups();
  const projects = (data ?? [])
    .filter((group) => !group.is_system && !group.archived_at)
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
  return (
    <>
      <Cards limit={SHOWN}>
        <CalendarCard
          name="Mein Kalender"
          groupId={null}
          onPress={() =>
            router.push({ pathname: '/(focused)/meetings', params: { tab: 'Kalender' } })
          }
        />
        {projects.map(({ id, name }) => (
          <CalendarCard
            key={id}
            name={name}
            groupId={id}
            onPress={() =>
              router.push({
                pathname: '/(focused)/projekte/[id]/[bereich]',
                params: { id, bereich: 'kalender' },
              })
            }
          />
        ))}
      </Cards>
      {isError && <Note>Deine Projekte konnten nicht geladen werden.</Note>}
    </>
  );
}
