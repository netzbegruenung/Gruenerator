import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type ReactNode, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { type MenuAction } from '../../components/common/ActionMenu';
import { useAllowedTools } from '../../config/adminToolsGate';
import { servesPath } from '../../config/product';

import { RecordDialog } from './components/RecordDialog';
import { UploadDialog } from './components/UploadDialog';
import { NEW_POLL_PATH } from './termine/paths';

const NEW_EXPENSES = '/reisekosten/neu';

/** What „Neu“ offers on the pages of „Termine“, with the dialogs it opens. */
export function useNewEntry(): {
  actions: MenuAction[];
  dialogs: ReactNode;
  upload: (recordingId: string | null) => void;
} {
  const navigate = useNavigate();
  const { tools } = useAllowedTools();
  const canRecord = tools.has('meetings');
  // In the address, so the shortcut and the recording pill can open the dialog.
  const [params, setParams] = useSearchParams();
  const isRecordOpen = params.has('aufnehmen');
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

  const recordActions: MenuAction[] = [
    { label: 'Aufnehmen', run: () => setRecordOpen(true), opensDialog: true },
    { label: 'Hochladen', run: () => upload(null), opensDialog: true },
  ];

  return {
    actions: [
      ...(canRecord ? recordActions : []),
      ...(tools.has('terminumfragen')
        ? [{ label: SCHEDULE_POLL_COPY.name, run: () => void navigate(NEW_POLL_PATH) }]
        : []),
      ...(servesPath(NEW_EXPENSES)
        ? [{ label: 'Reisekosten', run: () => void navigate(NEW_EXPENSES) }]
        : []),
    ],
    dialogs: (
      <>
        {canRecord && isRecordOpen && <RecordDialog onClose={() => setRecordOpen(false)} />}
        {uploading && <UploadDialog {...uploading} onClose={() => setUploading(null)} />}
      </>
    ),
    upload,
  };
}
