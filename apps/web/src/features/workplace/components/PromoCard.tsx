import { cn } from '@gruenerator/ui';
import { type ReactNode } from 'react';

import { DASH_CARD } from '../../../components/dashboard/dashboardStyles';

import { getToolTheme } from '@/config/toolTheme';

const HEADING = 'm-0 text-xl font-bold leading-tight text-foreground-heading md:text-2xl';
const SUB = 'm-0 mt-1.5 text-base text-(--dash-mg-sub)';

/**
 * One promotion card of the Arbeiten tab („Gestalte grüne Inhalte", „Dein Office"):
 * the picture on a tinted stage on top, then heading and line, and an optional
 * action at the bottom. Needs `dashboard-surface dashboard-neutral` above it.
 */
export function PromoCard({
  title,
  badge,
  text,
  picture,
  theme,
  action,
}: {
  title: string;
  badge?: string;
  text: string;
  picture: ReactNode;
  /** `toolTheme` key for the stage's tint. */
  theme: string;
  /** Sits at the bottom, so the actions of a row of cards line up. */
  action?: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex h-full flex-col overflow-hidden rounded-2xl md:rounded-[20px]',
        DASH_CARD
      )}
    >
      <div
        className={cn(
          'flex h-56 items-center justify-center overflow-hidden px-6',
          getToolTheme(theme)?.tile
        )}
      >
        {picture}
      </div>
      <div className="flex flex-1 flex-col p-6">
        <h3 className={cn(HEADING, 'flex flex-wrap items-center gap-2')}>
          {title}
          {badge && (
            <span className="rounded-full bg-primary-600 px-2 py-0.5 text-xs leading-tight font-bold text-white">
              {badge}
            </span>
          )}
        </h3>
        <p className={SUB}>{text}</p>
        {action && <div className="mt-auto pt-5">{action}</div>}
      </div>
    </div>
  );
}
