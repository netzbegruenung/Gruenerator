/**
 * The right-hand panel of the article editor (settings, publish check, chat). Mobile first: on a
 * phone it is a sheet from the bottom — half the height, dragged up to the full height or down to
 * close; the chat always takes the full height, a conversation needs it. From 761px it is a column
 * at the right edge, laid over the text up to 1100px and beside it from there on.
 */
import { cn } from '@gruenerator/shared/utils';
import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';

type Size = 'half' | 'full';

const SHEET_HEIGHT: Record<Size, string> = {
  half: '50dvh',
  full: 'calc(100dvh - 3rem - var(--mobile-keyboard-offset, 0px))',
};

/** Below this share of the screen a released sheet closes; above the second it goes full. */
const CLOSE_BELOW = 0.3;
const FULL_ABOVE = 0.65;

export function SidePanel({
  label,
  full = false,
  wide = false,
  onClose,
  children,
}: {
  label: string;
  /** Always at the full height on a phone (the chat). */
  full?: boolean;
  /** The chat's wider column. */
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const [size, setSize] = useState<Size>(full ? 'full' : 'half');
  const sheet = useRef<HTMLElement>(null);
  const drag = useRef<{ startY: number; startHeight: number } | null>(null);

  const setHeight = (value: string) => sheet.current?.style.setProperty('--sheet-h', value);

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    const box = sheet.current?.getBoundingClientRect();
    if (!box) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startY: event.clientY, startHeight: box.height };
    sheet.current?.classList.add('is-dragging');
  };
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (!drag.current) return;
    const height = drag.current.startHeight - (event.clientY - drag.current.startY);
    setHeight(`${Math.max(0, height)}px`);
  };
  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const start = drag.current;
    drag.current = null;
    sheet.current?.classList.remove('is-dragging');
    if (!start) return;
    const moved = event.clientY - start.startY;
    // A tap, not a drag: the button's click toggles the size.
    if (Math.abs(moved) < 6) return setHeight(SHEET_HEIGHT[size]);
    const share = (start.startHeight - moved) / window.innerHeight;
    if (share < CLOSE_BELOW) return onClose();
    const next: Size = full || share > FULL_ABOVE ? 'full' : 'half';
    setSize(next);
    setHeight(SHEET_HEIGHT[next]);
  };

  return (
    <>
      {/* On a phone the text behind the sheet is dimmed; a tap there closes the sheet. Hidden from
          assistive tech: Escape and the panel's own close button do the same. */}
      <button
        type="button"
        aria-hidden
        tabIndex={-1}
        data-sheet-backdrop
        className="fixed inset-0 z-[45] bg-black/30 min-[761px]:hidden"
        onClick={onClose}
      />
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape bubbling up from the panel's controls closes it */}
      <aside
        ref={sheet}
        aria-label={label}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.defaultPrevented) onClose();
        }}
        style={{ '--sheet-h': SHEET_HEIGHT[size] } as CSSProperties}
        className={cn(
          // Over the keyboard bar (z-40), which a selected picture leaves standing.
          'article-sheet z-50 flex flex-col bg-background-pure',
          // Phone: a sheet from the bottom, above the keyboard when it is open.
          'fixed inset-x-0 bottom-[var(--mobile-keyboard-offset,0px)] h-[var(--sheet-h)] rounded-t-2xl shadow-[0_-8px_24px_rgb(0_0_0/0.15)]',
          // Tablet: a column over the text.
          'min-[761px]:absolute min-[761px]:inset-y-0 min-[761px]:right-0 min-[761px]:left-auto min-[761px]:z-30 min-[761px]:h-auto min-[761px]:rounded-none min-[761px]:border-l min-[761px]:border-grey-200 min-[761px]:shadow-xl dark:min-[761px]:border-grey-700',
          wide ? 'min-[761px]:w-[400px]' : 'min-[761px]:w-[328px]',
          // Desktop: beside the text.
          'min-[1101px]:static min-[1101px]:shrink-0 min-[1101px]:shadow-none'
        )}
      >
        <button
          type="button"
          aria-label={size === 'full' ? 'Kleiner' : 'Größer'}
          className="flex h-6 shrink-0 cursor-grab touch-none items-center justify-center min-[761px]:hidden"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onClick={() => {
            if (full) return;
            const next: Size = size === 'full' ? 'half' : 'full';
            setSize(next);
            setHeight(SHEET_HEIGHT[next]);
          }}
        >
          <span aria-hidden className="h-1 w-10 rounded-full bg-grey-300 dark:bg-grey-600" />
        </button>
        {children}
      </aside>
    </>
  );
}
