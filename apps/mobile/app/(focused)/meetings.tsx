import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { useNeutralPageColor } from '../../components/common/NeutralBackdrop';
import { ALL_CALENDARS, CalendarPage } from '../../components/meetings/CalendarChoices';
import { CalendarList } from '../../components/meetings/CalendarList';
import { MeetingList } from '../../components/meetings/MeetingList';
import { type MEETINGS_FEATURES } from '../../components/meetings/meetingsFeatures';
import { overviewStyles } from '../../components/meetings/OverviewList';
import { PollList } from '../../components/meetings/PollList';
import { useTermineActions } from '../../components/meetings/useTermineActions';
import { SubpageAdd } from '../../components/navigation/SubpageAdd';
import { StaticUnderHeader, SubpageScreen } from '../../components/navigation/SubpageScreen';
import { useAllowedFeatures } from '../../hooks/useEarlyAccess';
import { useTheme } from '../../hooks/useTheme';

/** Each area is open to whoever may use its feature. */
const AREAS = [
  ['Kalender', 'kalender'],
  ['Aufnahmen', 'meetings'],
  [SCHEDULE_POLL_COPY.plural, 'terminumfragen'],
] as const satisfies [string, (typeof MEETINGS_FEATURES)[number]][];

/**
 * One area of „Termine“, opened from its heading in the tab or by a link: `/meetings/kalender`,
 * `/aufnahmen` or `/termine`. `ALL_CALENDARS` lists the own calendar and the projects'.
 */
export default function MeetingsScreen() {
  const theme = useTheme();
  const pageColor = useNeutralPageColor('eucalyptus');
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const { allowed, isLoading } = useAllowedFeatures();
  const { newPoll, upload, sheet } = useTermineActions();
  const [term, setTerm] = useState('');
  // A link to an area the person lacks lands on the recordings, or on what there is.
  const shown = AREAS.filter(([, feature]) => allowed.has(feature)).map(([name]) => name);
  const area =
    shown.find((name) => name === tab) ?? shown.find((n) => n === 'Aufnahmen') ?? shown[0];
  if (tab === ALL_CALENDARS && allowed.has('kalender')) {
    return (
      <SubpageScreen title="Kalender" isTestPhase pageColor={pageColor}>
        <CalendarPage />
      </SubpageScreen>
    );
  }
  // The calendar only shows what is made elsewhere.
  const add = area === 'Aufnahmen' ? upload : area === SCHEDULE_POLL_COPY.plural ? newPoll : null;

  return (
    <SubpageScreen
      title={area === 'Kalender' ? 'Mein Kalender' : (area ?? 'Termine')}
      isTestPhase={area === 'Kalender' || area === 'Aufnahmen'}
      pageColor={pageColor}
      {...(area === 'Aufnahmen' && {
        search: { placeholder: 'Aufnahmen durchsuchen', onChange: setTerm },
      })}
    >
      {area === 'Kalender' ? (
        <CalendarList />
      ) : area === 'Aufnahmen' ? (
        <MeetingList term={term} />
      ) : area === SCHEDULE_POLL_COPY.plural ? (
        <PollList />
      ) : isLoading ? null : (
        <StaticUnderHeader>
          <Text style={[overviewStyles.message, { color: theme.textSecondary }]}>
            „Termine“ ist für dein Konto nicht freigeschaltet.
          </Text>
        </StaticUnderHeader>
      )}
      {add && <SubpageAdd label={add.label} run={add.run} />}
      {sheet}
    </SubpageScreen>
  );
}
