import { type BriefingNewsList } from '@gruenerator/shared/monitor';
import { cn } from '@gruenerator/ui';

import { BriefingCard, type BriefingCardState } from './BriefingCard';

import { Bone } from '@/components/dashboard/Bone';
import { DASH_FOCUS, DASH_MUTED } from '@/components/dashboard/dashboardStyles';

const LIST = 'm-0 flex list-none flex-col gap-3.5 p-0';

/** Nachrichtenkarte: Schlagzeile, darunter Quelle · Zeit, eingeklappt `collapsed`, offen bis zu zehn. */
export function NewsCard({
  state,
  title,
  list,
  collapsed = 3,
  emptyText,
}: {
  state: BriefingCardState;
  title: string;
  list: BriefingNewsList;
  collapsed?: number;
  emptyText: string;
}) {
  const shown = state.open ? list.items : list.items.slice(0, collapsed);

  return (
    <BriefingCard state={state} title={title} busy={list.pending}>
      {list.pending ? (
        <ul className={LIST} aria-hidden>
          {Array.from({ length: collapsed }, (_, i) => (
            <li key={i} className="flex flex-col gap-2">
              <Bone className="h-4 w-full" />
              <Bone className="h-4 w-2/3" />
              <Bone className="h-3 w-40" />
            </li>
          ))}
        </ul>
      ) : shown.length === 0 ? (
        <p className={cn('m-0', DASH_MUTED)}>{emptyText}</p>
      ) : (
        <ul className={LIST}>
          {shown.map((item) => (
            <li key={item.key}>
              <a
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  'block rounded-md leading-[1.4] text-inherit no-underline hover:underline',
                  DASH_FOCUS
                )}
              >
                {item.title}
                <span className={cn('block text-sm', DASH_MUTED)}>
                  {[item.source, item.time].filter(Boolean).join(' · ')}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </BriefingCard>
  );
}
