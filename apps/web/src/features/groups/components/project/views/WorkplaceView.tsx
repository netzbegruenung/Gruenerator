import {
  type GroupFeedItem,
  WORKPLACE_FILTERS,
  type WorkplaceFilter,
  workplaceItems,
} from '@gruenerator/shared/groups';
import { cn, useIsMobile } from '@gruenerator/ui';
import { type ReactNode } from 'react';

import { PROJECT_GUTTER } from '../../ProjectCardHeader';
import { WorkplaceTile } from '../../WorkplaceTile';

interface WorkplaceViewProps {
  items: readonly GroupFeedItem[];
  filter: WorkplaceFilter;
  onFilter: (filter: WorkplaceFilter) => void;
  /** „Hinzufügen"; null, wo die Person nichts hinzufügen darf. Auf dem Handy steht es im Kopf. */
  action: ReactNode;
}

/** Workplace in voller Breite: alles gemeinsam Erstellte, nach Dokumenten oder Medien gefiltert. */
export function WorkplaceView({ items, filter, onFilter, action }: WorkplaceViewProps) {
  const isMobile = useIsMobile();
  const shown = workplaceItems(items, filter);
  return (
    <div className={cn('pt-2 pb-8 md:pt-6 md:pb-16', PROJECT_GUTTER)}>
      <div className="mb-[18px] flex flex-wrap items-center gap-2 md:mb-7">
        {/* Auf dem Handy steht der Titel im Kopf der Seite. */}
        {!isMobile && <h2 className="m-0 mr-4 text-2xl font-semibold">Workplace</h2>}
        <div
          role="group"
          aria-label="Filter"
          className="flex gap-2 max-md:w-full max-md:gap-0 max-md:rounded-[14px] max-md:bg-secondary-50 max-md:p-[3px] dark:max-md:bg-grey-800"
        >
          {WORKPLACE_FILTERS.map((f) => {
            const on = f.id === filter;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={on}
                onClick={() => onFilter(f.id)}
                className={cn(
                  'h-11 cursor-pointer font-[inherit] text-base text-foreground',
                  isMobile
                    ? cn(
                        'flex-1 rounded-[11px] border-none',
                        on ? 'bg-card font-bold shadow-sm' : 'bg-transparent'
                      )
                    : cn(
                        'rounded-full border px-[18px] font-bold',
                        on
                          ? 'border-primary-600 bg-primary-600 text-white'
                          : 'border-grey-200 bg-card hover:bg-background-alt dark:border-grey-700'
                      )
                )}
              >
                {f.label}
              </button>
            );
          })}
        </div>
        {!isMobile && action && <div className="ml-auto">{action}</div>}
      </div>
      {shown.length === 0 ? (
        <p className="m-0 py-2xl text-center text-muted-foreground">
          {filter === 'medien'
            ? 'Noch keine Sharepics oder Videos im Projekt.'
            : filter === 'dokumente'
              ? 'Noch keine Docs, Sheets, Präsentationen oder Boards im Projekt.'
              : 'Hier arbeiten alle im Projekt gemeinsam: an Docs, Sheets, Boards, Sharepics und Videos.'}
        </p>
      ) : (
        <ul
          aria-label="Inhalte im Workplace"
          className="m-0 grid list-none grid-cols-2 gap-x-3 gap-y-[18px] p-0 md:grid-cols-[repeat(auto-fill,minmax(208px,1fr))] md:gap-x-6 md:gap-y-9"
        >
          {shown.map((item) => (
            <li key={item.key} className="min-w-0">
              <WorkplaceTile item={item} size={isMobile ? 'phone' : 'view'} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
