import { useIsTouchDevice } from '@gruenerator/shared/hooks';
import {
  cn,
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  Input,
} from '@gruenerator/ui';
import { useState } from 'react';
import { PiClock } from 'react-icons/pi';

import { parseTime, timeChoices } from './slots';
import { field } from './styles';

/**
 * A time to pick from a list or to type. A click anywhere in it opens the list. Touch devices keep
 * their own time picker, which opens on a tap and needs no keyboard.
 */
export function TimeField({
  label,
  value,
  after = '',
  isInvalid = false,
  onChange,
}: {
  label: string;
  value: string;
  /** Offers only times after this one. */
  after?: string;
  isInvalid?: boolean;
  /** Empty when the person cleared the field. */
  onChange: (time: string) => void;
}) {
  const isTouch = useIsTouchDevice();
  /** What is being typed; null while the field shows its value. */
  const [draft, setDraft] = useState<string | null>(null);

  if (isTouch) {
    return (
      <Input
        type="time"
        aria-label={label}
        aria-invalid={isInvalid}
        value={value}
        onChange={({ target }) => onChange(target.value)}
        className={cn(
          field,
          'w-28 min-w-0 shrink px-3 max-[699px]:px-2 max-[699px]:[&::-webkit-calendar-picker-indicator]:hidden'
        )}
      />
    );
  }

  const commit = () => {
    if (draft === null) return;
    const time = draft.trim() ? parseTime(draft) : '';
    if (time !== null && time !== value) onChange(time);
    setDraft(null);
  };

  return (
    <Combobox
      items={timeChoices({ value, after, typed: draft ?? '' })}
      filter={null}
      autoHighlight={draft !== null}
      value={value || null}
      onValueChange={(time: string | null) => {
        // Emptying the text also ends up here; that counts once the field is left.
        if (time === null) return;
        setDraft(null);
        onChange(time);
      }}
      inputValue={draft ?? value}
      onInputValueChange={(text, { reason }) => {
        if (reason === 'input-change' || reason === 'input-clear') setDraft(text);
      }}
    >
      <ComboboxInput
        aria-label={label}
        aria-invalid={isInvalid}
        inputMode="numeric"
        showTrigger={false}
        onFocus={({ target }) => target.select()}
        onBlur={commit}
        className={cn(
          field,
          'w-28 min-w-0 shrink dark:bg-background [&_input]:h-full [&_input]:cursor-pointer [&_input]:rounded-control [&_input]:pr-8 [&_input]:pl-3 [&_input]:text-widget [&>[data-slot=input-group-addon]]:hidden'
        )}
      >
        <PiClock
          aria-hidden
          className="pointer-events-none absolute right-3 size-4 text-muted-foreground"
        />
      </ComboboxInput>
      <ComboboxContent className="min-w-(--anchor-width) rounded-control">
        <ComboboxList aria-label={label} className="max-h-64">
          {(time: string) => (
            <ComboboxItem
              key={time}
              value={time}
              className="cursor-pointer py-2 pl-3 text-widget data-selected:bg-primary-50 data-selected:text-primary-700 dark:data-selected:bg-primary-900 dark:data-selected:text-primary-200"
            >
              {time}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
