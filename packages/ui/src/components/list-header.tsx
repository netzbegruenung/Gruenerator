import { type ComponentProps, type ReactNode, useEffect, useState } from 'react';
import { PiCaretDown, PiMagnifyingGlass, PiPlus } from 'react-icons/pi';

import { cn } from '../lib/cn';

import { Badge } from './badge';
import { Button } from './button';
import { followInApp } from './entry-list';

/** Round icon button in the head of a list (sort, marketplace …). */
export const listHeaderTool = 'size-11 rounded-full text-foreground';

/**
 * The button that creates something, by default the trigger of a menu „Neu“; with
 * children it does one thing. On a phone it floats in reach of the thumb, level with „Support“.
 */
export function NewButton({ className, children, ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border-none bg-secondary-600 px-5 font-[inherit] text-widget font-normal text-white hover:bg-secondary-700',
        'max-md:fixed max-md:bottom-[calc(1rem+env(safe-area-inset-bottom))] max-md:left-1/2 max-md:z-10 max-md:min-h-12 max-md:-translate-x-1/2 max-md:px-6 max-md:shadow-lg',
        className
      )}
      {...props}
    >
      <PiPlus aria-hidden className="size-5" />
      {children ?? (
        <>
          Neu
          <PiCaretDown aria-hidden className="size-4" />
        </>
      )}
    </button>
  );
}

export interface ListHeaderProps {
  title: string;
  /**
   * Empty for a list without areas. `badge`: a small warning next to the label,
   * e.g. „Experimentell“.
   */
  tabs: readonly { href: string; label: string; badge?: string }[];
  /** The `href` of the open tab. */
  current: string;
  onNavigate?: (href: string) => void;
  searchLabel: string;
  searchPlaceholder: string;
  /** Called once per search and not per letter, so the list below renders as rarely. */
  onSearch: (search: string) => void;
  /** Icon buttons that belong to the open tab. */
  tools?: ReactNode;
  /** Usually a `NewButton`. */
  action: ReactNode;
}

/** The head of a list page: title, tabs, search and one button. Nothing moves between the tabs. */
export function ListHeader({
  title,
  tabs,
  current,
  onNavigate,
  searchLabel,
  searchPlaceholder,
  onSearch,
  tools,
  action,
}: ListHeaderProps) {
  const [term, setTerm] = useState('');
  // On a phone the field stays hidden until asked for.
  const [isShown, setIsShown] = useState(false);
  const search = term.trim();
  useEffect(() => {
    const timer = setTimeout(() => onSearch(search), 250);
    return () => clearTimeout(timer);
  }, [search, onSearch]);

  return (
    <header className="relative mb-8 max-md:mb-4">
      <h1 className="m-0 text-[28px] leading-tight font-bold text-foreground-heading">{title}</h1>
      <div
        className={cn(
          'mt-4 flex min-h-11 flex-wrap items-center gap-2 max-md:mt-2',
          // On a phone search and button stand elsewhere: without tabs the row is empty.
          tabs.length === 0 && 'max-md:min-h-0'
        )}
      >
        {tabs.length > 0 && (
          <nav
            aria-label="Bereiche"
            className="mr-auto -ml-4 flex flex-wrap gap-x-1 gap-y-2 max-md:ml-0 max-md:gap-x-0"
          >
            {tabs.map(({ href, label, badge }) => {
              const isCurrent = href === current;
              return (
                <a
                  key={href}
                  href={href}
                  aria-current={isCurrent ? 'page' : undefined}
                  onClick={(event) => followInApp(event, href, onNavigate)}
                  className={cn(
                    'relative flex h-9 items-center rounded-full px-4 text-widget no-underline max-md:px-3 max-[22.4rem]:px-2',
                    // 44px for the finger, 36px for the eye.
                    "after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
                    isCurrent
                      ? 'bg-secondary-200 text-secondary-900 dark:bg-secondary-800 dark:text-white'
                      : 'text-muted-foreground hover:bg-background-alt hover:text-foreground'
                  )}
                >
                  {label}
                  {badge && (
                    <Badge className="ml-2 bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100">
                      {badge}
                    </Badge>
                  )}
                </a>
              );
            })}
          </nav>
        )}
        {/* Search and button wrap together; before that the search gets narrower. */}
        <div className="contents min-w-0 md:flex md:grow md:basis-[300px] md:justify-end md:gap-2">
          {/* On a phone next to the title, so the tabs have the whole row. */}
          <div className="flex shrink-0 max-md:absolute max-md:-top-1 max-md:-right-2.5">
            {tools}
            <Button
              variant="ghost"
              size="icon"
              className={cn(listHeaderTool, 'md:hidden')}
              aria-label="Suchen"
              aria-expanded={isShown}
              onClick={() => setIsShown((shown) => !shown)}
            >
              <PiMagnifyingGlass aria-hidden className="size-5" />
            </Button>
          </div>
          <div
            role="search"
            className={cn(
              'flex h-11 min-w-0 items-center gap-2.5 rounded-full border border-solid border-grey-200 bg-background px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary-600 max-md:basis-full md:w-[320px] dark:border-grey-700',
              !isShown && !term && 'max-md:hidden'
            )}
          >
            <PiMagnifyingGlass aria-hidden className="size-5 shrink-0 text-muted-foreground" />
            <input
              type="search"
              aria-label={searchLabel}
              placeholder={searchPlaceholder}
              maxLength={200}
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              className="h-full min-w-0 flex-1 border-none bg-transparent font-[inherit] text-widget text-foreground outline-none placeholder:text-muted-foreground pointer-coarse:text-base"
            />
          </div>
          {action}
        </div>
      </div>
    </header>
  );
}
