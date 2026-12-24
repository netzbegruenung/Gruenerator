import { MEETING_TITLE_MAX, type Meeting } from '@gruenerator/contracts';
import { Dialog, DialogFrame } from '@gruenerator/ui';
import { useRef, useState } from 'react';

import { messageOf, useRenameMeeting } from '../useMeetings';

import { primaryButton } from './buttons';
import { ErrorText } from './ErrorText';

export function RenameDialog({ meeting, onClose }: { meeting: Meeting; onClose: () => void }) {
  const [title, setTitle] = useState(meeting.title);
  const rename = useRenameMeeting(meeting.id);
  const nameRef = useRef<HTMLInputElement>(null);
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogFrame title="Meeting umbenennen" className="sm:max-w-[440px]" initialFocus={nameRef}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (title.trim()) rename.mutate(title.trim(), { onSuccess: onClose });
          }}
        >
          <label className="flex flex-col gap-1">
            Name
            <input
              ref={nameRef}
              onFocus={(event) => event.target.select()}
              type="text"
              value={title}
              maxLength={MEETING_TITLE_MAX}
              onChange={(event) => setTitle(event.target.value)}
              className="h-12 rounded-control border border-solid border-grey-400 bg-background px-3 font-[inherit] text-base text-foreground dark:border-grey-600"
            />
          </label>
          {rename.error && <ErrorText>{messageOf(rename.error)}</ErrorText>}
          <button
            type="submit"
            disabled={!title.trim() || rename.isPending}
            className={`${primaryButton} self-end`}
          >
            Speichern
          </button>
        </form>
      </DialogFrame>
    </Dialog>
  );
}
