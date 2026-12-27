import { calendarColorSchema, type OwnCalendar, CALENDAR_NAME_MAX } from '@gruenerator/contracts';
import { Dialog, DialogFrame } from '@gruenerator/ui';
import { useRef, useState } from 'react';

import { primaryButton } from '../components/buttons';
import { ErrorText } from '../components/ErrorText';
import { textField } from '../components/fields';
import { messageOf } from '../useMeetings';

import { ColorSwatches } from './ColorDialog';
import { useCreateCalendar } from './useOwnCalendars';

/** A new own calendar, with name and colour. */
export function CalendarDialog({
  taken,
  onClose,
}: {
  /** The colours of the other own calendars; the first free one is proposed. */
  taken: OwnCalendar['color'][];
  onClose: () => void;
}) {
  const colors = calendarColorSchema.options;
  const [name, setName] = useState('');
  const [color, setColor] = useState(
    () => colors.find((other) => !taken.includes(other)) ?? colors[0]!
  );
  const create = useCreateCalendar();
  const nameRef = useRef<HTMLInputElement>(null);
  const submit = () => {
    if (!name.trim() || create.isPending) return;
    create.mutate({ name: name.trim(), color }, { onSuccess: onClose });
  };
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogFrame
        title="Kalender anlegen"
        className="sm:max-w-[440px]"
        initialFocus={nameRef}
        // A stray click must not throw away what was entered.
        onInteractOutside={(event) => {
          if (name || create.isPending) event.preventDefault();
        }}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <label className="flex flex-col gap-1">
            Name
            <input
              ref={nameRef}
              type="text"
              value={name}
              maxLength={CALENDAR_NAME_MAX}
              onChange={(event) => setName(event.target.value)}
              className={textField}
            />
          </label>
          <fieldset className="m-0 flex flex-col gap-2 border-none p-0">
            <legend className="p-0">Farbe</legend>
            <ColorSwatches
              colors={colors}
              chosen={color}
              onChoose={(chosen) => setColor(calendarColorSchema.parse(chosen))}
            />
          </fieldset>
          {create.error && <ErrorText>{messageOf(create.error)}</ErrorText>}
          <button
            type="submit"
            disabled={!name.trim() || create.isPending}
            className={`${primaryButton} self-end`}
          >
            Anlegen
          </button>
        </form>
      </DialogFrame>
    </Dialog>
  );
}
