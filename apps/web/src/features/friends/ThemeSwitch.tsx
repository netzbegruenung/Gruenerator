import { cn } from '@gruenerator/ui';
import { Moon, Sun } from 'lucide-react';

import { DASH_FOCUS } from '@/components/dashboard/dashboardStyles';
import useDarkMode from '@/components/hooks/useDarkMode';

/** Hell oder dunkel, als Schiebeschalter mit Sonne und Mond. */
export function ThemeSwitch({ className }: { className?: string }) {
  const [dark, toggle] = useDarkMode();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dunkelmodus"
      title={dark ? 'Zu Hell wechseln' : 'Zu Dunkel wechseln'}
      onClick={toggle}
      className={cn(
        'flex h-11 cursor-pointer items-center rounded-full border-0 bg-transparent p-0',
        DASH_FOCUS,
        className
      )}
    >
      <span className="relative flex h-[34px] w-[68px] items-center justify-between rounded-full bg-(--dash-mg-tint-2) px-[9px]">
        <span
          className={cn(
            'absolute top-[3px] left-[3px] size-7 rounded-full shadow-[0_1px_4px_rgba(16,40,26,0.25)] transition-transform duration-300 motion-reduce:transition-none',
            dark ? 'translate-x-[34px] bg-(--dash-mg)' : 'bg-(--dash-card)'
          )}
        />
        <Sun
          aria-hidden
          className={cn('relative size-4', dark ? 'text-muted-foreground' : 'text-(--dash-mg-ink)')}
        />
        <Moon
          aria-hidden
          className={cn('relative size-4', dark ? 'text-(--dash-on-mg)' : 'text-muted-foreground')}
        />
      </span>
    </button>
  );
}
