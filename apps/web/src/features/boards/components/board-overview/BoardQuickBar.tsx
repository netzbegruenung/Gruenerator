import { PillButton } from '@gruenerator/shared/components/EditorChrome';
import { Popover, PopoverContent, PopoverTrigger } from '@gruenerator/ui';
import { memo, type ReactNode, useEffect, useRef, useState } from 'react';
import { FiArchive, FiFilter, FiSearch, FiX } from 'react-icons/fi';

import { useBoardEmbedded } from '../../context/BoardEmbedContext';

import type { QuickFilter } from '../../hooks/useViewData';

import { cn } from '@/utils/cn';

const QUICK_FILTERS: { id: QuickFilter; label: string }[] = [
  { id: 'mine', label: 'Meine' },
  { id: 'overdue', label: 'Überfällig' },
  { id: 'unassigned', label: 'Ohne Zuständige' },
];

const CHIP =
  'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs border cursor-pointer transition-colors';
const CHIP_ON = 'bg-primary-600/10 text-primary-600 dark:text-primary-400 border-primary-600/30';
const CHIP_OFF =
  'bg-transparent text-muted-foreground hover:text-foreground border-grey-200 dark:border-grey-700 hover:bg-grey-100 dark:hover:bg-grey-800';

export interface BoardQuickFilterState {
  search: string;
  onSearchChange: (value: string) => void;
  quickFilters: QuickFilter[];
  onToggleQuickFilter: (filter: QuickFilter) => void;
  /** Hide „Meine“ when no user is known. */
  hasUser: boolean;
  includeArchived: boolean;
  onToggleArchived: () => void;
}

/**
 * Search behind a magnifier: one click (or `/`) opens a field inside the pill;
 * it stays open while it holds a query, so a filtered board says so.
 */
export const BoardSearchControl = memo(function BoardSearchControl({
  search,
  onSearchChange,
}: Pick<BoardQuickFilterState, 'search' | 'onSearchChange'>) {
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const shown = open || search.length > 0;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      setOpen(true);
      requestAnimationFrame(() => inputRef.current?.focus());
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!shown) {
    return (
      <PillButton
        aria-label="Karten durchsuchen"
        aria-keyshortcuts="/"
        onClick={() => {
          setOpen(true);
          requestAnimationFrame(() => inputRef.current?.focus());
        }}
      >
        <FiSearch />
      </PillButton>
    );
  }

  return (
    <div className="flex items-center gap-1 pl-3 pr-1 h-9 rounded-full bg-grey-100 dark:bg-grey-800">
      <FiSearch aria-hidden="true" className="shrink-0 text-grey-500" size={15} />
      <input
        ref={inputRef}
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onSearchChange('');
            setOpen(false);
          }
        }}
        placeholder="Suchen …"
        aria-label="Karten durchsuchen"
        // 16px: anything smaller makes iOS Safari zoom the page on focus.
        className="w-36 max-sm:w-28 bg-transparent border-none outline-none text-base sm:text-sm"
      />
      {search && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onSearchChange('')}
          aria-label="Suche leeren"
          className="flex items-center justify-center w-7 h-7 rounded-full text-grey-500 hover:text-foreground bg-transparent border-none cursor-pointer"
        >
          <FiX size={14} />
        </button>
      )}
    </div>
  );
});

/**
 * One filter button for the quick filters, archived cards and — in expert mode —
 * the view's own filter, sort and group rules (`viewRules`).
 */
export const BoardFilterControl = memo(function BoardFilterControl({
  quickFilters,
  onToggleQuickFilter,
  hasUser,
  includeArchived,
  onToggleArchived,
  ruleCount,
  viewRules,
}: Omit<BoardQuickFilterState, 'search' | 'onSearchChange'> & {
  /** Filter rules of the open view, counted on the button. */
  ruleCount: number;
  viewRules?: ReactNode;
}) {
  const chips = hasUser ? QUICK_FILTERS : QUICK_FILTERS.filter((c) => c.id !== 'mine');
  const count = quickFilters.length + (includeArchived ? 1 : 0) + ruleCount;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <PillButton
          variant={count > 0 ? 'label' : 'icon'}
          aria-label={count > 0 ? `Filter, ${count} aktiv` : 'Filter'}
          active={count > 0}
        >
          <FiFilter />
          {count > 0 && <span aria-hidden="true">{count}</span>}
        </PillButton>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={14} className="w-80 rounded-[20px] p-4">
        <p className="m-0 mb-2 text-xs font-semibold text-grey-500">Schnellfilter</p>
        <div className="flex flex-wrap gap-1.5">
          {chips.map((chip) => {
            const on = quickFilters.includes(chip.id);
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={on}
                onClick={() => onToggleQuickFilter(chip.id)}
                className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}
              >
                {chip.label}
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={includeArchived}
            onClick={onToggleArchived}
            className={`${CHIP} ${includeArchived ? CHIP_ON : CHIP_OFF}`}
          >
            <FiArchive size={11} />
            Archivierte anzeigen
          </button>
        </div>
        {viewRules && (
          <>
            <p className="m-0 mt-4 mb-2 text-xs font-semibold text-grey-500">Diese Ansicht</p>
            {viewRules}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
});

/**
 * Shown only while something filters the board: what it is, each removable.
 * Without it cards would vanish with no visible reason once the menu is closed.
 */
export const BoardActiveFilters = memo(function BoardActiveFilters({
  quickFilters,
  onToggleQuickFilter,
  includeArchived,
  onToggleArchived,
  ruleCount,
  onClearRules,
}: Pick<
  BoardQuickFilterState,
  'quickFilters' | 'onToggleQuickFilter' | 'includeArchived' | 'onToggleArchived'
> & { ruleCount: number; onClearRules: () => void }) {
  const embedded = useBoardEmbedded();
  if (quickFilters.length === 0 && !includeArchived && ruleCount === 0) return null;
  const labels = new Map(QUICK_FILTERS.map((f) => [f.id, f.label]));

  return (
    <div
      className={cn(
        'z-10 flex flex-wrap items-center gap-1.5 pb-xs',
        embedded ? 'px-4 md:px-6 xl:px-8' : 'px-md sm:px-lg'
      )}
    >
      {quickFilters.map((id) => (
        <button
          key={id}
          type="button"
          onClick={() => onToggleQuickFilter(id)}
          aria-label={`Filter „${labels.get(id)}“ entfernen`}
          className={`${CHIP} ${CHIP_ON}`}
        >
          {labels.get(id)}
          <FiX size={11} aria-hidden="true" />
        </button>
      ))}
      {includeArchived && (
        <button
          type="button"
          onClick={onToggleArchived}
          aria-label="Archivierte ausblenden"
          className={`${CHIP} ${CHIP_ON}`}
        >
          <FiArchive size={11} aria-hidden="true" />
          Archivierte
          <FiX size={11} aria-hidden="true" />
        </button>
      )}
      {ruleCount > 0 && (
        <button
          type="button"
          onClick={onClearRules}
          aria-label="Filterregeln der Ansicht entfernen"
          className={`${CHIP} ${CHIP_ON}`}
        >
          {ruleCount === 1 ? '1 Filterregel' : `${ruleCount} Filterregeln`}
          <FiX size={11} aria-hidden="true" />
        </button>
      )}
    </div>
  );
});
