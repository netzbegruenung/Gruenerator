import { MAX_AUDIO_BYTES, MAX_AUDIO_MB, MAX_VIDEO_UPLOAD_MB } from '@gruenerator/contracts';
import { Dialog, DialogFrame, FileCard, toast, UploadZone } from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { PiMicrophone } from 'react-icons/pi';
import { useNavigate } from 'react-router-dom';

import { isVideoUpload, MEDIA_ACCEPT } from '../../transkription/utils/mediaType';
import { evaluationPath } from '../paths';
import { submitUpload } from '../recorder/submissions';

import { plainButton, primaryButton } from './buttons';
import { Consent } from './Consent';

const LIMITS = `Audio bis ${MAX_AUDIO_MB} MB, Video bis ${MAX_VIDEO_UPLOAD_MB / 1024} GB`;

/** `recordingId`: the failed meeting the file is for, or null for a new one. */
export function UploadDialog({
  recordingId,
  onClose,
}: {
  recordingId: string | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [file, setFile] = useState<File | null>(null);
  const [hasConsent, setHasConsent] = useState(false);

  const choose = (chosen: File) => {
    if (!isVideoUpload(chosen) && chosen.size > MAX_AUDIO_BYTES) {
      toast.error(`Audiodateien dürfen höchstens ${MAX_AUDIO_MB} MB groß sein.`);
      return;
    }
    setFile(chosen);
  };

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogFrame
        title="Aufnahme hochladen"
        description={
          recordingId
            ? 'Die Aufnahme liegt nicht mehr auf diesem Gerät. Wähle die Datei noch einmal aus.'
            : 'Danach bekommst du Zusammenfassung, Beschlüsse und Aufgaben.'
        }
        className="sm:max-w-[440px]"
      >
        {file ? (
          <FileCard
            name={file.name}
            size={file.size}
            icon={<PiMicrophone size={20} />}
            onRemove={() => setFile(null)}
          />
        ) : (
          <UploadZone
            onFileSelected={choose}
            accept={MEDIA_ACCEPT}
            maxSizeMB={MAX_VIDEO_UPLOAD_MB}
            icon={<PiMicrophone className="size-8" />}
            subtitle={LIMITS}
            className="px-4 py-8"
            onError={(message) => toast.error(message)}
          />
        )}
        <Consent checked={hasConsent} onChange={setHasConsent} />
        <div className="flex flex-col gap-1">
          <button
            type="button"
            className={primaryButton}
            disabled={!file || !hasConsent}
            onClick={() => {
              if (!file) return;
              const id = recordingId ?? crypto.randomUUID();
              void submitUpload(queryClient, id, file);
              onClose();
              void navigate(evaluationPath(id));
            }}
          >
            Auswerten
          </button>
          <button type="button" className={plainButton} onClick={onClose}>
            Abbrechen
          </button>
        </div>
      </DialogFrame>
    </Dialog>
  );
}
