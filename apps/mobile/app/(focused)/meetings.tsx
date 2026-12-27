import { useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Fab } from '../../components/common/Fab';
import { SegmentedControl } from '../../components/common/SegmentedControl';
import { CalendarList } from '../../components/meetings/CalendarList';
import { MeetingList } from '../../components/meetings/MeetingList';
import { PollList } from '../../components/meetings/PollList';
import { UploadSheet } from '../../components/meetings/UploadSheet';
import { useHasProjectCalendar } from '../../components/meetings/useCalendar';
import { SubpageScreen } from '../../components/navigation/SubpageScreen';
import {
  discardRecording,
  type PickedRecording,
  pickRecording,
} from '../../services/documentPicker';
import { sendMeetingUpload } from '../../stores/meetingUploadStore';
import { spacing } from '../../theme';

const TABS = ['Kalender', 'Aufnahmen', 'Grudels'].map((label) => ({
  value: label,
  label,
  short: label,
  disabled: false,
}));

/**
 * „Termine“, with the tabs of web (`/meetings/kalender`, `/meetings/aufnahmen`,
 * `/meetings/termine`); the calendar is a list here.
 * The tabs scroll with the list: iOS lays the header over the page and insets
 * only a list that comes first.
 */
export default function MeetingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // A link to `/meetings/kalender` or `/meetings/termine` names its tab.
  const { tab: linkedTab } = useLocalSearchParams<{ tab?: string }>();
  const [chosen, setTab] = useState(linkedTab ?? 'Aufnahmen');
  // Same gate as a project's calendar; a link there lands on the default tab.
  const hasCalendar = useHasProjectCalendar(false);
  const tab = chosen === 'Kalender' && !hasCalendar ? 'Aufnahmen' : chosen;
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
      params: { path: '/meetings/termine/neu', title: 'Neuer Grudel' },
    });

  const handleSend = (file: PickedRecording) => {
    setRecording(null);
    void sendMeetingUpload(queryClient, { id: randomUUID(), file });
  };
  const handleCancel = () => {
    if (recording) discardRecording(recording);
    setRecording(null);
  };
  // The calendar only shows what is made elsewhere.
  const add =
    tab === 'Kalender'
      ? null
      : isMeetings
        ? { label: 'Aufnahme hochladen', run: () => void pickRecording().then(setRecording) }
        : { label: 'Neuer Grudel', run: handleNewPoll };

  const tabs = (
    <SegmentedControl
      options={hasCalendar ? TABS : TABS.filter((t) => t.value !== 'Kalender')}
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
      {tab === 'Kalender' ? (
        <CalendarList header={tabs} />
      ) : isMeetings ? (
        <MeetingList header={tabs} term={term} />
      ) : (
        <PollList header={tabs} />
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
      <UploadSheet file={recording} onSend={handleSend} onClose={handleCancel} />
    </SubpageScreen>
  );
}
