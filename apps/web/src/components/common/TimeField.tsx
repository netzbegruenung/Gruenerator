import { useIsTouchDevice } from '@gruenerator/shared/hooks';
import {
  cn,
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  Input,
} from '@gruenerator/ui';
import { type ComponentProps, useState } from 'react';
import { PiClock } from 'react-icons/pi';

const two = (n: number) => String(n).padStart(2, '0');

/** What a person types as a time: „9“, „930“, „9.30“, „09:30 Uhr“. Null when it is none. */
function parseTime(text: string): string | null {
  const match = /^(\d{1,2})(?:[:.]?(\d{2})|[:.])?(?:\s*uhr)?$/i.exec(text.trim());
  if (!match) return null;
  const [hours, minutes] = [Number(match[1]), Number(match[2] ?? 0)];
  return hours < 24 && minutes < 60 ? `${two(hours)}:${two(minutes)}` : null;
}

const QUARTERS = Array.from(
  { length: 24 * 4 },
  (_, i) => `${two(Math.floor(i / 4))}:${two((i % 4) * 15)}`
);

/** The times on offer, always with the current or the typed one, even if it is no quarter hour. */
function timeChoices(value: string, after: string, typed: string): string[] {
  if (typed) {
    const time = parseTime(typed);
    if (!time) return [];
    // „9“ also offers 9:15, 9:30 and 9:45. What was typed itself stays even if it is not after
    // `after`: the form around it says what is wrong.
    const isHour = time.endsWith(':00');
    return [
      time,
      ...QUARTERS.filter((q) => isHour && q > time && q > after && q.startsWith(time.slice(0, 2))),
    ];
  }
  const offered = QUARTERS.filter((quarter) => quarter > after);
  return value && !offered.includes(value) ? [...offered, value].sort() : offered;
}

/**
 * A time (`HH:mm`) to pick from a list or to type. A click anywhere in it opens the list. Touch
 * devices keep their own time picker, which opens on a tap and needs no keyboard.
 */
export function TimeField({
  value,
  after = '',
  onChange,
  className,
  ...input
}: {
  value: string;
  /** Offers only times after this one. */
  after?: string;
  /** Empty when the person cleared the field. */
  onChange: (time: string) => void;
  /** The box, to match the fields around it. */
  className?: string;
} & Pick<
  ComponentProps<'input'>,
  'id' | 'required' | 'aria-label' | 'aria-invalid' | 'aria-describedby'
>) {
  const isTouch = useIsTouchDevice();
  /** What is being typed; null while the field shows its value. */
  const [draft, setDraft] = useState<string | null>(null);

  if (isTouch) {
    return (
      <Input
        type="time"
        value={value}
        onChange={({ target }) => onChange(target.value)}
        className={cn('px-3 [&::-webkit-calendar-picker-indicator]:hidden', className)}
        {...input}
      />
    );
  }

  const typed = draft?.trim() ?? '';
  const commit = () => {
    if (draft === null) return;
    const time = typed ? parseTime(typed) : '';
    if (time !== null && time !== value) onChange(time);
    setDraft(null);
  };

  return (
    <Combobox
      items={timeChoices(value, after, typed)}
      filter={null}
      autoHighlight={typed !== ''}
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
        {...input}
        inputMode="numeric"
        showTrigger={false}
        onFocus={({ target }) => target.select()}
        onBlur={commit}
        onKeyDown={(event) => {
          // Enter must not send a form while what is typed is no time.
          if (event.key === 'Enter' && draft !== null && !parseTime(typed)) event.preventDefault();
        }}
        className={cn(
          'shadow-none [&_input]:h-full [&_input]:cursor-pointer [&_input]:rounded-[inherit] [&_input]:pr-8 [&_input]:pl-3 [&_input]:text-[length:inherit] [&>[data-slot=input-group-addon]]:hidden',
          className
        )}
      >
        <PiClock
          aria-hidden
          className="pointer-events-none absolute right-3 size-4 text-muted-foreground"
        />
      </ComboboxInput>
      <ComboboxContent className="min-w-(--anchor-width) rounded-control">
        <ComboboxEmpty>Keine Uhrzeit</ComboboxEmpty>
        <ComboboxList aria-label="Uhrzeiten" className="max-h-64">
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
