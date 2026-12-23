import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';

import { cn } from '@/utils/cn';

interface ColumnTabsProps {
  columns: { id: string; name: string; count: number }[];
  /** The board's scroller; each column in it carries `data-kanban-column`. */
  scrollerRef: RefObject<HTMLDivElement | null>;
  after?: ReactNode;
}

const columnsIn = (scroller: HTMLElement) => [
  ...scroller.querySelectorAll<HTMLElement>('[data-kanban-column]'),
];

/**
 * One column per screen in a narrow board: these tabs say which columns there
 * are and jump to them. Swiping scrolls the board and moves the active tab.
 */
export function ColumnTabs({ columns, scrollerRef, after }: ColumnTabsProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const active = columns.some((c) => c.id === activeId) ? activeId : columns[0]?.id;

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const onScroll = () => {
      const centre = scroller.scrollLeft + scroller.clientWidth / 2;
      const current = columnsIn(scroller).find((el) => el.offsetLeft + el.offsetWidth >= centre);
      if (current?.dataset.kanbanColumn) setActiveId(current.dataset.kanbanColumn);
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', onScroll);
  }, [scrollerRef]);

  // Keep the active tab in sight without touching any other scroller.
  useEffect(() => {
    const list = listRef.current;
    const tab = list?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (list && tab) list.scrollLeft = tab.offsetLeft - 48;
  }, [active]);

  const show = (id: string) => {
    const scroller = scrollerRef.current;
    const target = scroller && columnsIn(scroller).find((el) => el.dataset.kanbanColumn === id);
    if (!target) return;
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    scroller.scrollTo({
      left: target.offsetLeft - parseFloat(getComputedStyle(scroller).paddingLeft),
      top: 0,
      behavior: smooth ? 'smooth' : 'auto',
    });
  };

  return (
    <div className="z-10 hidden shrink-0 items-center gap-1 px-4 pb-1 @max-xl:flex">
      <div
        ref={listRef}
        role="group"
        aria-label="Spalten"
        className="relative flex min-w-0 flex-1 gap-1 overflow-x-auto motion-safe:scroll-smooth [scrollbar-width:none]"
      >
        {columns.map((column) => (
          <button
            key={column.id}
            type="button"
            aria-pressed={column.id === active}
            onClick={() => show(column.id)}
            className={cn(
              'h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-full border-none px-3.5 font-[inherit] text-[15px]',
              column.id === active
                ? 'bg-secondary-50 text-foreground dark:bg-grey-800'
                : 'bg-transparent text-muted-foreground'
            )}
          >
            {column.name}
            <span className="ml-1.5 text-muted-foreground tabular-nums">{column.count}</span>
          </button>
        ))}
      </div>
      {after}
    </div>
  );
}
