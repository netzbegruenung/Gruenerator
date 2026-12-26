import { useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Fab } from '../../components/common/Fab';
import { SegmentedControl } from '../../components/common/SegmentedControl';
import { MeetingList } from '../../components/meetings/MeetingList';
import { PollList } from '../../components/meetings/PollList';
import { UploadSheet } from '../../components/meetings/UploadSheet';
import { SubpageScreen } from '../../components/navigation/SubpageScreen';
import {
  discardRecording,
  type PickedRecording,
  pickRecording,
} from '../../services/documentPicker';
import { sendMeetingUpload } from '../../stores/meetingUploadStore';
import { spacing } from '../../theme';

const TABS = ['Aufnahmen', 'Terminumfragen'].map((label) => ({
  value: label,
  label,
  short: label,
  disabled: false,
}));

/**
 * „Termine“, with two of the tabs on web (`/meetings/aufnahmen`, `/meetings/termine`).
 * The tabs scroll with the list: iOS lays the header over the page and insets
 * only a list that comes first.
 */
export default function MeetingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // A link to `/meetings/termine` opens on the second tab.
  const { tab: linkedTab } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState(linkedTab ?? 'Aufnahmen');
  const [term, setTerm] = useState('');
  const isMeetings = tab === 'Aufnahmen';
  const queryClient = useQueryClient();
  const [recording, setRecording] = useState<PickedRecording | null>(null);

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

  const handleSend = (file: PickedRecording) => {
    setRecording(null);
    void sendMeetingUpload(queryClient, { id: randomUUID(), file });
  };
  const handleCancel = () => {
    if (recording) discardRecording(recording);
    setRecording(null);
  };
  const add = isMeetings
    ? { label: 'Aufnahme hochladen', run: () => void pickRecording().then(setRecording) }
    : { label: 'Neue Terminumfrage', run: handleNewPoll };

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
      title="Termine"
      {...(isMeetings && { search: { placeholder: 'Aufnahmen durchsuchen', onChange: setTerm } })}
    >
      {isMeetings ? <MeetingList header={tabs} term={term} /> : <PollList header={tabs} />}
      {Platform.OS === 'ios' && (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button icon="plus" accessibilityLabel={add.label} onPress={add.run} />
        </Stack.Toolbar>
      )}
      {Platform.OS !== 'ios' && (
        <Fab
          icon="add"
          label={add.label}
          onPress={add.run}
          style={{ bottom: Math.max(insets.bottom, spacing.medium) }}
        />
      )}
      <UploadSheet file={recording} onSend={handleSend} onClose={handleCancel} />
    </SubpageScreen>
  );
}
