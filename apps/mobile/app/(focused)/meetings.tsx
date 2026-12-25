import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Fab } from '../../components/common/Fab';
import { SegmentedControl } from '../../components/common/SegmentedControl';
import { MeetingList } from '../../components/meetings/MeetingList';
import { PollList } from '../../components/meetings/PollList';
import { SubpageScreen } from '../../components/navigation/SubpageScreen';
import { spacing } from '../../theme';

const TABS = ['Meetings', 'Terminumfragen'].map((label) => ({
  value: label,
  label,
  short: label,
  disabled: false,
}));

const NEW_POLL = 'Neue Terminumfrage';

/**
 * Meetings, with the same two tabs as on web (`/meetings`, `/meetings/termine`).
 * The tabs scroll with the list: iOS lays the header over the page and insets
 * only a list that comes first.
 */
export default function MeetingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState('Meetings');
  const [term, setTerm] = useState('');
  const isMeetings = tab === 'Meetings';

  const handleTab = (next: string) => {
    setTab(next);
    setTerm('');
  };
  const handleNewPoll = () =>
    router.push({
      pathname: '/(fullscreen)/web-viewer',
      // Creating leads on to the poll itself, so the bar names both.
      params: { path: '/meetings/termine/neu', title: 'Neue Terminumfrage' },
    });

  const tabs = (
    <SegmentedControl
      options={TABS}
      value={tab}
      onChange={handleTab}
      accessibilityLabel="Bereich"
      variant="track"
    />
  );

  return (
    <SubpageScreen
      title="Meetings"
      {...(isMeetings && { search: { placeholder: 'Meetings durchsuchen', onChange: setTerm } })}
    >
      {isMeetings ? <MeetingList header={tabs} term={term} /> : <PollList header={tabs} />}
      {!isMeetings && Platform.OS === 'ios' && (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button icon="plus" accessibilityLabel={NEW_POLL} onPress={handleNewPoll} />
        </Stack.Toolbar>
      )}
      {!isMeetings && Platform.OS !== 'ios' && (
        <Fab
          icon="add"
          label={NEW_POLL}
          onPress={handleNewPoll}
          style={{ bottom: Math.max(insets.bottom, spacing.medium) }}
        />
      )}
    </SubpageScreen>
  );
}
