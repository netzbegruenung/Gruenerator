import { MoreVertical } from 'lucide-react';
import { type ReactNode } from 'react';

import { cn } from '../../lib/utils';

/** A row of the sidebar list, chat or not. The right padding lines its end up with the stars above. */
export const ROW_CLASS =
  'group flex min-h-9 w-full items-center gap-2 rounded-md py-1.5 pl-3 pr-[9px] transition-colors hover:bg-secondary-50 motion-reduce:transition-none max-md:min-h-11 dark:hover:bg-secondary-800/40';

export const MORE_TRIGGER_CLASS =
  'flex h-6 w-6 items-center justify-center rounded opacity-0 transition-opacity hover:bg-primary/10 aria-expanded:opacity-100 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 motion-reduce:transition-none pointer-coarse:opacity-100';

/**
 * The right end of a row: the format icon, and the „Mehr Optionen" button that
 * takes its place on hover and keyboard focus. Touch has neither, so there both
 * stand side by side.
 */
export function RowEnd({ icon, menu }: { icon: ReactNode; menu: ReactNode }) {
  if (!icon && !menu) return null;
  return (
    <span className="relative flex h-6 min-w-6 shrink-0 items-center justify-end">
      {icon && (
        <span
          className={cn(
            'flex size-6 items-center justify-center',
            menu &&
              'pointer-events-none absolute inset-y-0 right-0 transition-opacity group-hover:opacity-0 group-has-[:focus-visible]:opacity-0 group-has-[[aria-expanded=true]]:opacity-0 motion-reduce:transition-none pointer-coarse:static pointer-coarse:!opacity-100'
          )}
        >
          {icon}
        </span>
      )}
      {menu}
    </span>
  );
}

const OPENS_MENU_KEYS = new Set(['Enter', ' ', 'ArrowDown']);

/**
 * Stands in for a row's menu until it is needed. Every Radix menu root
 * registers its own capture-phase keydown listener on `document`, and each of
 * those re-adds two pointer listeners per keystroke — with one menu per row
 * (thousands for heavy users) every keypress anywhere in the app cost ~20 ms.
 */
export function MoreButton({ onActivate }: { onActivate: () => void }) {
  const activate = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    onActivate();
  };
  return (
    <button
      type="button"
      className={MORE_TRIGGER_CLASS}
      aria-label="Mehr Optionen"
      aria-haspopup="menu"
      aria-expanded={false}
      // Like Radix's trigger: mouse opens on press, touch on click so a
      // scroll that starts on the button doesn't open the menu.
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button === 0 && !e.ctrlKey) activate(e);
      }}
      onClick={activate}
      onKeyDown={(e) => {
        if (OPENS_MENU_KEYS.has(e.key)) activate(e);
      }}
    >
      <MoreVertical className="h-3.5 w-3.5" />
    </button>
  );
}
