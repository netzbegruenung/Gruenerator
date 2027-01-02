import { useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import {
  discardRecording,
  type PickedRecording,
  pickRecording,
} from '../../services/documentPicker';
import { sendMeetingUpload } from '../../stores/meetingUploadStore';

import { UploadSheet } from './UploadSheet';

/** What the plus of „Termine“ makes. `sheet` belongs on the page, after its list. */
export function useTermineActions() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [recording, setRecording] = useState<PickedRecording | null>(null);
  const handleSend = (file: PickedRecording) => {
    setRecording(null);
    void sendMeetingUpload(queryClient, { id: randomUUID(), file });
  };
  const handleCancel = () => {
    if (recording) discardRecording(recording);
    setRecording(null);
  };
  return {
    newPoll: {
      label: 'Neue Terminumfrage',
      run: () =>
        router.push({
          pathname: '/(fullscreen)/web-viewer',
          // Creating leads on to the poll itself, so the bar names both.
          params: { path: '/meetings/termine/neu', title: 'Neue Terminumfrage' },
        }),
    },
    upload: {
      label: 'Aufnahme hochladen',
      run: () => void pickRecording().then(setRecording),
    },
    sheet: <UploadSheet file={recording} onSend={handleSend} onClose={handleCancel} />,
  };
}
