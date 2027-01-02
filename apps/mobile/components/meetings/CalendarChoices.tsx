import { useUserGroups } from '@gruenerator/shared/groups';
import { agendaDays, entryTimeLabel, formatPollDay } from '@gruenerator/shared/utils';
import { useRouter } from 'expo-router';
import { FlatList } from 'react-native';

import { Cards, Note, PREVIEW_SHOWN, Section } from '../common/CardSection';
import { EntryLine } from '../common/EntryCard';
import { UnderHeader } from '../navigation/SubpageScreen';

import { CardGap, overviewStyles } from './OverviewList';
import { TermineCard } from './TermineCard';
import { useUpcomingEntries } from './useCalendar';

/** What the page with all calendars is called in `/(focused)/meetings`. */
export const ALL_CALENDARS = 'Alle Kalender';

interface CalendarChoice {
  name: string;
  /** null: the own one. */
  groupId: string | null;
}

/** One calendar to open, with what comes next in it. */
function CalendarCard({ name, groupId }: CalendarChoice) {
  const router = useRouter();
  const onPress = () =>
    groupId === null
      ? router.push({ pathname: '/(focused)/meetings', params: { tab: 'Kalender' } })
      : router.push({
          pathname: '/(focused)/projekte/[id]/[bereich]',
          params: { id: groupId, bereich: 'kalender' },
        });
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
    <TermineCard title={name} kind="event" onPress={onPress}>
      <EntryLine lines={1}>{line}</EntryLine>
    </TermineCard>
  );
}

/** The calendars, as on web: the own one first, then the projects. */
function useCalendarChoices() {
  const { data, isError } = useUserGroups();
  const projects = (data ?? [])
    .filter((group) => !group.is_system && !group.archived_at)
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const choices: CalendarChoice[] = [
    { name: 'Mein Kalender', groupId: null },
    ...projects.map(({ id, name }) => ({ name, groupId: id })),
  ];
  return {
    choices,
    missing: isError ? <Note>Deine Projekte konnten nicht geladen werden.</Note> : undefined,
  };
}

const keyOf = ({ groupId }: CalendarChoice) => groupId ?? 'own';

/** On the Termine tab: the first ones, under a heading that opens the page with all of them. */
export function CalendarSection() {
  const router = useRouter();
  const { choices, missing } = useCalendarChoices();
  return (
    <Section
      title="Kalender"
      isTestPhase
      onShowAll={
        choices.length > 1
          ? () => router.push({ pathname: '/(focused)/meetings', params: { tab: ALL_CALENDARS } })
          : undefined
      }
    >
      <Cards>
        {choices.slice(0, PREVIEW_SHOWN).map((choice) => (
          <CalendarCard key={keyOf(choice)} {...choice} />
        ))}
      </Cards>
      {missing}
    </Section>
  );
}

/** All of them, as a page. Each asks for its own entries, so only those near the screen do. */
export function CalendarPage() {
  const { choices, missing } = useCalendarChoices();
  return (
    <UnderHeader>
      <FlatList
        data={choices}
        keyExtractor={keyOf}
        renderItem={({ item }) => <CalendarCard {...item} />}
        initialNumToRender={8}
        windowSize={3}
        contentContainerStyle={overviewStyles.content}
        ItemSeparatorComponent={CardGap}
        ListFooterComponent={missing}
      />
    </UnderHeader>
  );
}
