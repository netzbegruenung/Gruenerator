import * as React from 'react';

import { useDismissibleHover } from '../hooks/use-dismissible-hover';
import { cn } from '../lib/cn';

type TooltipSide = 'top' | 'bottom' | 'left' | 'right';

interface LiteTooltipProps {
  label: string;
  side?: TooltipSide;
  children: React.ReactElement;
  className?: string;
}

const sideClasses: Record<TooltipSide, string> = {
  top: 'bottom-full left-1/2 -translate-x-1/2 mb-1.5',
  bottom: 'top-full left-1/2 -translate-x-1/2 mt-1.5',
  left: 'right-full top-1/2 -translate-y-1/2 mr-1.5',
  right: 'left-full top-1/2 -translate-y-1/2 ml-1.5',
};

function LiteTooltip({ label, side = 'bottom', children, className }: LiteTooltipProps) {
  // WCAG 1.4.13: the tooltip sits inside the hover wrapper, so the pointer can
  // rest on it; the delayed close lets it cross the gap from the trigger.
  const { active, show, scheduleHide } = useDismissibleHover<true>();

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- hover only mirrors the tooltip; the wrapped child owns the keyboard and focus behaviour
    <div
      className={cn('relative inline-flex', className)}
      onMouseEnter={() => show(true)}
      onMouseLeave={scheduleHide}
    >
      {children}
      {active && (
        <div
          role="tooltip"
          className={cn(
            'absolute z-50 whitespace-nowrap rounded-md px-2 py-1 text-xs',
            'bg-foreground-heading text-background-pure shadow-sm',
            'animate-in fade-in-0 zoom-in-95 duration-100',
            sideClasses[side]
          )}
        >
          {label}
        </div>
      )}
    </div>
  );
}

export { LiteTooltip, type LiteTooltipProps };
