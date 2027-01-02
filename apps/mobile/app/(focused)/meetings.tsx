import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Fab } from '../../components/common/Fab';
import { CalendarList } from '../../components/meetings/CalendarList';
import { MeetingList } from '../../components/meetings/MeetingList';
import { type MEETINGS_FEATURES } from '../../components/meetings/meetingsFeatures';
import { overviewStyles } from '../../components/meetings/OverviewList';
import { PollList } from '../../components/meetings/PollList';
import { useTermineActions } from '../../components/meetings/useTermineActions';
import { SubpageScreen } from '../../components/navigation/SubpageScreen';
import { useAllowedFeatures } from '../../hooks/useEarlyAccess';
import { useTheme } from '../../hooks/useTheme';
import { spacing } from '../../theme';

/** Each area is open to whoever may use its feature. */
const AREAS = [
  ['Kalender', 'kalender'],
  ['Aufnahmen', 'meetings'],
  ['Grudels', 'terminumfragen'],
] as const satisfies [string, (typeof MEETINGS_FEATURES)[number]][];

/** One area of „Termine“, opened by a link: `/meetings/kalender`, `/aufnahmen` or `/termine`. */
export default function MeetingsScreen() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const { allowed, isLoading } = useAllowedFeatures();
  const { newPoll, upload, sheet } = useTermineActions();
  const [term, setTerm] = useState('');
  // A link to an area the person lacks lands on the recordings, or on what there is.
  const shown = AREAS.filter(([, feature]) => allowed.has(feature)).map(([name]) => name);
  const area =
    shown.find((name) => name === tab) ?? shown.find((n) => n === 'Aufnahmen') ?? shown[0];
  // The calendar only shows what is made elsewhere.
  const add = area === 'Aufnahmen' ? upload : area === 'Grudels' ? newPoll : null;

  return (
    <SubpageScreen
      title={area === 'Kalender' ? 'Mein Kalender' : (area ?? 'Termine')}
      {...(area === 'Aufnahmen' && {
        search: { placeholder: 'Aufnahmen durchsuchen', onChange: setTerm },
      })}
    >
      {area === 'Kalender' ? (
        <CalendarList />
      ) : area === 'Aufnahmen' ? (
        <MeetingList term={term} />
      ) : area === 'Grudels' ? (
        <PollList />
      ) : isLoading ? null : (
        <Text style={[overviewStyles.message, { color: theme.textSecondary }]}>
          „Termine“ ist für dein Konto nicht freigeschaltet.
        </Text>
      )}
      {add && Platform.OS === 'ios' && (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button icon="plus" accessibilityLabel={add.label} onPress={add.run} />
        </Stack.Toolbar>
      )}
      {add && Platform.OS !== 'ios' && (
        <Fab
          icon="add"
          label={add.label}
          onPress={add.run}
          style={{ bottom: Math.max(insets.bottom, spacing.medium) }}
        />
      )}
      {sheet}
    </SubpageScreen>
  );
}
