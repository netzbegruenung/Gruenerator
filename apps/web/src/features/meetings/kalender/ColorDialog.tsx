import { Dialog, DialogFrame } from '@gruenerator/ui';
import { useRef, type RefObject } from 'react';
import { PiCheckBold } from 'react-icons/pi';

import { CALENDAR_COLORS, COLOR_NAMES, colorValue, type CalendarColor } from './colors';

/** One radio per colour, inside a fieldset that says what is coloured. */
export function ColorSwatches({
  colors,
  chosen,
  onChoose,
  current,
}: {
  colors: readonly CalendarColor[];
  chosen: CalendarColor | null;
  onChoose: (color: CalendarColor) => void;
  /** Set on the chosen one, to focus it. */
  current?: RefObject<HTMLInputElement | null>;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {colors.map((color) => (
        <label
          key={color}
          title={COLOR_NAMES[color]}
          className="relative grid size-11 cursor-pointer place-items-center rounded-full has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-foreground"
        >
          <input
            ref={chosen === color ? current : null}
            type="radio"
            name="calendar-color"
            aria-label={COLOR_NAMES[color]}
            className="absolute inset-0 m-0 cursor-pointer appearance-none rounded-full"
            checked={chosen === color}
            onChange={() => onChoose(color)}
          />
          <span
            aria-hidden
            className="pointer-events-none relative grid size-8 place-items-center rounded-full text-white"
            style={{ backgroundColor: colorValue(color) }}
          >
            {chosen === color && <PiCheckBold className="size-5" />}
          </span>
        </label>
      ))}
    </div>
  );
}

/** The colour of one calendar; a choice applies at once. `null` is the automatic one. */
export function ColorDialog({
  name,
  chosen,
  onChoose,
  onClose,
  colors = CALENDAR_COLORS,
  canBeAutomatic = true,
}: {
  name: string;
  chosen: CalendarColor | null;
  onChoose: (color: CalendarColor | null) => void;
  onClose: () => void;
  colors?: readonly CalendarColor[];
  canBeAutomatic?: boolean;
}) {
  const current = useRef<HTMLInputElement>(null);
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogFrame title="Farbe ändern" className="sm:max-w-[360px]" initialFocus={current}>
        <fieldset className="m-0 flex flex-col gap-2 border-none p-0">
          <legend className="p-0 break-words">Farbe für „{name}“</legend>
          {canBeAutomatic && (
            <label className="flex min-h-11 cursor-pointer items-center gap-2">
              <input
                ref={chosen ? null : current}
                type="radio"
                name="calendar-color"
                className="size-4 accent-primary-600"
                checked={!chosen}
                onChange={() => onChoose(null)}
              />
              Automatisch
            </label>
          )}
          <ColorSwatches colors={colors} chosen={chosen} onChoose={onChoose} current={current} />
        </fieldset>
      </DialogFrame>
    </Dialog>
  );
}
