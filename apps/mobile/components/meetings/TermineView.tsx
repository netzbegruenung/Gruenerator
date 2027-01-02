import { useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useState, type ReactElement } from 'react';
import { Text } from 'react-native';

import { useAllowedFeatures } from '../../hooks/useEarlyAccess';
import { useTheme } from '../../hooks/useTheme';
import {
  discardRecording,
  type PickedRecording,
  pickRecording,
} from '../../services/documentPicker';
import { sendMeetingUpload } from '../../stores/meetingUploadStore';
import { SegmentedControl } from '../common/SegmentedControl';

import { CalendarList } from './CalendarList';
import { MeetingList } from './MeetingList';
import { type MEETINGS_FEATURES } from './meetingsFeatures';
import { overviewStyles } from './OverviewList';
import { PollList } from './PollList';
import { UploadSheet } from './UploadSheet';

/** Each tab is open to whoever may use its feature. */
const TABS = (
  [
    ['Kalender', 'kalender'],
    ['Aufnahmen', 'meetings'],
    ['Grudels', 'terminumfragen'],
  ] as const satisfies [string, (typeof MEETINGS_FEATURES)[number]][]
).map(([label, feature]) => ({
  value: label,
  label,
  short: label,
  disabled: false,
  feature,
}));

/** What the page around the lists draws: the list comes first, for iOS's scroll view search. */
export interface TermineParts {
  content: ReactElement | null;
  /** Only the recordings can be searched. */
  search: { value: string; placeholder: string; onChange: (query: string) => void } | null;
  /** What the plus does; the calendar only shows what is made elsewhere. */
  add: { label: string; run: () => void } | null;
}

/**
 * „Termine“, with the tabs of web (`/meetings/kalender`, `/meetings/aufnahmen`,
 * `/meetings/termine`); the calendar is a list here. It is a tab of the app
 * (`app/(tabs)/termine`) and the page a link opens (`app/(focused)/meetings`),
 * so the frame comes from outside. The tabs scroll with the list: iOS lays the
 * header over the page and insets only a list that comes first.
 */
export function TermineView({
  initialTab,
  children,
}: {
  initialTab: string;
  children: (parts: TermineParts) => ReactElement;
}) {
  const router = useRouter();
  const [chosen, setTab] = useState(initialTab);
  const theme = useTheme();
  const { allowed, isLoading } = useAllowedFeatures();
  const shown = TABS.filter(({ feature }) => allowed.has(feature));
  // A link to a tab the person lacks lands on the recordings, or on what there is.
  const tab = [chosen, 'Aufnahmen', shown[0]?.value].find((value) =>
    shown.some((t) => t.value === value)
  );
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
  const add =
    tab === 'Kalender'
      ? null
      : isMeetings
        ? { label: 'Aufnahme hochladen', run: () => void pickRecording().then(setRecording) }
        : { label: 'Neuer Grudel', run: handleNewPoll };

  if (!tab) {
    return children({
      content: isLoading ? null : (
        <Text style={[overviewStyles.message, { color: theme.textSecondary }]}>
          „Termine“ ist für dein Konto nicht freigeschaltet.
        </Text>
      ),
      search: null,
      add: null,
    });
  }

  const tabs = (
    <SegmentedControl
      options={shown}
      value={tab}
      onChange={handleTab}
      accessibilityLabel="Bereich"
      variant="track"
    />
  );

  return children({
    content: (
      <>
        {tab === 'Kalender' ? (
          <CalendarList header={tabs} />
        ) : isMeetings ? (
          <MeetingList header={tabs} term={term} />
        ) : (
          <PollList header={tabs} />
        )}
        <UploadSheet file={recording} onSend={handleSend} onClose={handleCancel} />
      </>
    ),
    search: isMeetings
      ? { value: term, placeholder: 'Aufnahmen durchsuchen', onChange: setTerm }
      : null,
    add,
  });
}
