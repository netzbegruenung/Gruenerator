import { Dialog, DialogFrame } from '@gruenerator/ui';
import { useRef } from 'react';
import { PiCheckBold } from 'react-icons/pi';

import { CALENDAR_COLORS, COLOR_NAMES, colorValue, type CalendarColor } from './colors';

/** The colour of one calendar; a choice applies at once. `null` is the automatic one. */
export function ColorDialog({
  name,
  chosen,
  onChoose,
  onClose,
}: {
  name: string;
  chosen: CalendarColor | null;
  onChoose: (color: CalendarColor | null) => void;
  onClose: () => void;
}) {
  const current = useRef<HTMLInputElement>(null);
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogFrame title="Farbe ändern" className="sm:max-w-[360px]" initialFocus={current}>
        <fieldset className="m-0 flex flex-col gap-2 border-none p-0">
          <legend className="p-0 break-words">Farbe für „{name}“</legend>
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
          <div className="flex flex-wrap gap-1">
            {CALENDAR_COLORS.map((color) => (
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
        </fieldset>
      </DialogFrame>
    </Dialog>
  );
}
