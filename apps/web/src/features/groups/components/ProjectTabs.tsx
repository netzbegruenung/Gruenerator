import { cn } from '@gruenerator/ui';
import { type KeyboardEvent, useRef } from 'react';

import { PROJECT_TAB_LABELS, type ProjectTab } from './projectView';

export const PROJECT_TABPANEL_ID = 'projekt-reiter-inhalt';

interface ProjectTabsProps {
  tabs: readonly ProjectTab[];
  active: ProjectTab;
  onSelect: (tab: ProjectTab) => void;
  /** Reiter mit Neuem seit dem letzten Besuch: ein Punkt, keine Gesamtzahl. */
  newCounts?: Partial<Record<ProjectTab, number>>;
}

/**
 * Reiter der Projektseite. Pfeiltasten wechseln (roving tabindex), wie es
 * `role="tablist"` verspricht. „Infos" gibt es nur schmal: dort steht die
 * Seitenleiste nicht neben, sondern in einem eigenen Reiter.
 */
export function ProjectTabs({ tabs, active, onSelect, newCounts = {} }: ProjectTabsProps) {
  const listRef = useRef<HTMLDivElement>(null);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(e.key)) return;
    // Nur sichtbare Reiter: „Infos" ist breit ausgeblendet.
    const buttons = Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? []
    ).filter((b) => getComputedStyle(b).display !== 'none');
    const index = buttons.findIndex((b) => b.dataset.tab === active);
    const last = buttons.length - 1;
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? last
          : (index + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
    const target = buttons[next];
    if (!target) return;
    e.preventDefault();
    onSelect(target.dataset.tab as ProjectTab);
    target.focus();
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label="Projektansicht"
      className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]"
    >
      {tabs.map((tab) => {
        const selected = tab === active;
        const fresh = newCounts[tab] ?? 0;
        return (
          <button
            key={tab}
            type="button"
            role="tab"
            id={`projekt-reiter-${tab}`}
            data-tab={tab}
            aria-selected={selected}
            aria-controls={PROJECT_TABPANEL_ID}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(tab)}
            onKeyDown={onKeyDown}
            className={cn(
              'inline-flex h-[38px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-700',
              tab === 'infos' && 'min-[900px]:hidden',
              selected
                ? 'border-secondary-600 bg-secondary-600 text-white'
                : 'border-grey-200 bg-card text-foreground hover:bg-background-alt dark:border-grey-700'
            )}
          >
            {PROJECT_TAB_LABELS[tab]}
            {fresh > 0 && !selected ? (
              <>
                <span aria-hidden className="size-[7px] rounded-full bg-[#d9822b]" />
                <span className="sr-only">, {fresh} neu</span>
              </>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
