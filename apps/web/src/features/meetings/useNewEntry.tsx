import { type ReactNode, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { type MenuAction } from '../../components/common/ActionMenu';
import { servesPath } from '../../config/product';

import { RecordDialog } from './components/RecordDialog';
import { UploadDialog } from './components/UploadDialog';
import { RECENT_PATH } from './paths';
import { NEW_POLL_PATH } from './termine/paths';

/** Whether the product serves recordings, the calendar and expenses, or only the polls. */
export const HAS_RECORDINGS = servesPath(RECENT_PATH);

/** What „Neu“ offers on the pages of „Termine“, with the dialogs it opens. */
export function useNewEntry(): {
  actions: MenuAction[];
  dialogs: ReactNode;
  upload: (recordingId: string | null) => void;
} {
  const navigate = useNavigate();
  // In the address, so the shortcut and the recording pill can open the dialog.
  const [params, setParams] = useSearchParams();
  const isRecordOpen = HAS_RECORDINGS && params.has('aufnehmen');
  const setRecordOpen = (isOpen: boolean) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (isOpen) next.set('aufnehmen', '1');
        else next.delete('aufnehmen');
        return next;
      },
      { replace: true }
    );
  const [uploading, setUploading] = useState<{ recordingId: string | null } | null>(null);
  const upload = (recordingId: string | null) => setUploading({ recordingId });

  const poll: MenuAction = { label: 'Grudel', run: () => void navigate(NEW_POLL_PATH) };
  const actions: MenuAction[] = HAS_RECORDINGS
    ? [
        { label: 'Aufnehmen', run: () => setRecordOpen(true), opensDialog: true },
        { label: 'Hochladen', run: () => upload(null), opensDialog: true },
        poll,
        { label: 'Reisekosten', run: () => void navigate('/reisekosten/neu') },
      ]
    : [poll];

  return {
    actions,
    dialogs: (
      <>
        {isRecordOpen && <RecordDialog onClose={() => setRecordOpen(false)} />}
        {uploading && <UploadDialog {...uploading} onClose={() => setUploading(null)} />}
      </>
    ),
    upload,
  };
}
