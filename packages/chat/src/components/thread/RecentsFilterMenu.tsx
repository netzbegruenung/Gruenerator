'use client';

import { RECENTS_FILTERS, type RecentsFilter } from '@gruenerator/shared/hooks';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
  useIsMobile,
} from '@gruenerator/ui';
import { Check, SlidersHorizontal, TextAlignStart } from 'lucide-react';
import { type ComponentProps, useState } from 'react';

import { hasStudio } from '../../lib/instanceState';
import { cn } from '../../lib/utils';

import { RECENT_KIND_ICONS } from './RecentKindIcon';

interface RecentsFilterMenuProps {
  filter: RecentsFilter;
  onChange: (filter: RecentsFilter) => void;
}

const isFilter = (value: string): value is RecentsFilter =>
  RECENTS_FILTERS.some(({ id }) => id === value);

/**
 * At rest the button is only transparent, never removed, so the keyboard
 * reaches it; an active filter keeps it in view.
 */
function FilterButton({
  active,
  className,
  ...props
}: ComponentProps<'button'> & { active: boolean }) {
  return (
    <button
      type="button"
      aria-label="Filtern"
      className={cn(
        'flex size-7 shrink-0 items-center justify-center rounded-lg transition-opacity focus-visible:opacity-100 aria-expanded:opacity-100 group-hover/recents:opacity-100 motion-reduce:transition-none [@media(hover:none)]:opacity-100',
        active
          ? 'bg-primary-50 text-primary-600 opacity-100 dark:bg-primary-900/40 dark:text-primary-300'
          : 'text-grey-600 opacity-0 hover:bg-black/[0.04] aria-expanded:bg-black/[0.07] dark:text-grey-300 dark:hover:bg-white/[0.06] dark:aria-expanded:bg-white/[0.1]',
        className
      )}
      {...props}
    >
      <SlidersHorizontal className="size-[17px]" strokeWidth={1.8} aria-hidden />
    </button>
  );
}

function FilterLabel({
  id,
  label,
  checked,
}: {
  id: RecentsFilter;
  label: string;
  checked: boolean;
}) {
  const Icon = id === 'all' ? TextAlignStart : RECENT_KIND_ICONS[id];
  return (
    <>
      <Icon className="size-4 text-grey-500 dark:text-grey-400" strokeWidth={1.8} aria-hidden />
      <span className="flex-1 text-left">{label}</span>
      {checked && (
        <Check
          className="size-4 text-primary-600 dark:text-primary-300"
          strokeWidth={2}
          aria-hidden
        />
      )}
    </>
  );
}

/** Narrows „Zuletzt" to one format: a menu, on phones a sheet from below. */
export function RecentsFilterMenu({ filter, onChange }: RecentsFilterMenuProps) {
  const isMobile = useIsMobile();
  const [sheetOpen, setSheetOpen] = useState(false);
  const active = filter !== 'all';
  const filters = RECENTS_FILTERS.filter(
    ({ id }) => (id !== 'sharepic' && id !== 'video') || hasStudio()
  );

  if (isMobile) {
    return (
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetTrigger asChild>
          <FilterButton active={active} className="-mr-2 size-11" />
        </SheetTrigger>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          aria-describedby={undefined}
          className="gap-0 rounded-t-2xl p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        >
          <SheetTitle className="sr-only">Filtern</SheetTitle>
          <div role="radiogroup" aria-label="Filtern">
            {filters.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={id === filter}
                onClick={() => {
                  onChange(id);
                  setSheetOpen(false);
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-base active:bg-black/[0.04] dark:active:bg-white/[0.06]"
              >
                <FilterLabel id={id} label={label} checked={id === filter} />
              </button>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <FilterButton active={active} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[200px] rounded-xl shadow-xl">
        <DropdownMenuRadioGroup
          value={filter}
          onValueChange={(value) => {
            if (isFilter(value)) onChange(value);
          }}
        >
          {filters.map(({ id, label }) => (
            <DropdownMenuRadioItem
              key={id}
              value={id}
              indicator="none"
              className="h-9 gap-2.5 rounded-lg px-2.5"
            >
              <FilterLabel id={id} label={label} checked={id === filter} />
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
