import { type MouseEvent, type ReactNode } from 'react';

import { cn } from '../lib/cn';

import { CardActionsMenu } from './card-actions';
import { InteractiveCard, interactiveCardControl } from './interactive-card';

/** Room at the sides grows with the window; on very wide screens the page stops growing. */
export const entryListPage = 'max-w-[1760px] md:px-10 xl:px-16 max-md:pt-14 max-md:pb-32';

/** The rows lie on the page itself; only the hover area reaches past the text edge. */
export const entryRow =
  '-mx-4 block rounded-xl px-4 py-4 text-widget max-md:-mx-3 max-md:px-3 max-md:py-3';
export const entryRowLink = `${entryRow} text-foreground no-underline hover:bg-background-alt`;

/** One entry per row, a thin line between them. */
export function EntryList({ children }: { children: ReactNode }) {
  return (
    <ul className="m-0 list-none p-0 [&>li:not(:last-child)]:border-0 [&>li:not(:last-child)]:border-b [&>li:not(:last-child)]:border-solid [&>li:not(:last-child)]:border-grey-200 dark:[&>li:not(:last-child)]:border-grey-800">
      {children}
    </ul>
  );
}

/** What every entry looks like: a small picture, the title, and everything else in grey below. */
export function EntryContent({
  thumb,
  title,
  mark,
  children,
}: {
  thumb: ReactNode;
  title: string;
  /** Right after the title: something is waiting here. */
  mark?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-4 max-md:gap-3">
      {thumb}
      <span className="min-w-0">
        {/* Side by side, so the mark never drops to a line of its own. */}
        <span className="flex items-center text-widget-title leading-snug text-grey-950 dark:text-white">
          <span className="min-w-0 break-words hyphens-auto">{title}</span>
          {mark}
        </span>
        {children && <span className="mt-0.5 block text-sm text-muted-foreground">{children}</span>}
      </span>
    </span>
  );
}

/** Navigates in the app's router; a click with a modifier (new tab) stays with the browser. */
export function followInApp(
  event: MouseEvent<HTMLElement>,
  href: string,
  onNavigate: ((href: string) => void) | undefined
) {
  if (!onNavigate || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  onNavigate(href);
}

export interface EntryRowProps {
  /** Without it the row leads nowhere (a public project one is not a member of). */
  href?: string;
  onNavigate?: (href: string) => void;
  title: string;
  thumb: ReactNode;
  /** The grey line; empty parts are left out. */
  detail: readonly (string | null | undefined)[];
  /** Entries of the „…“ menu; without them and without `onDelete` there is no menu. */
  menu?: ReactNode;
  onDelete?: (() => void) | undefined;
  /** A control of its own in place of the menu. */
  action?: ReactNode;
}

/**
 * An entry that can carry a menu or a button next to its link (`InteractiveCard`:
 * one tab stop for the row). With a mouse the menu shows on hover.
 */
export function EntryRow({
  href,
  onNavigate,
  title,
  thumb,
  detail,
  menu,
  onDelete,
  action,
}: EntryRowProps) {
  const detailText = detail.filter(Boolean).join(' · ');
  const content = (
    <span className="flex items-center gap-4 max-md:gap-2">
      <EntryContent thumb={thumb} title={title}>
        {detailText && <span className="block truncate">{detailText}</span>}
      </EntryContent>
      {action ? (
        <span className={cn('shrink-0', interactiveCardControl)}>{action}</span>
      ) : (
        <CardActionsMenu
          onDelete={onDelete}
          className={cn(
            interactiveCardControl,
            'max-md:-mr-2.5 [&_button]:size-11 [&_button]:text-muted-foreground',
            'pointer-fine:opacity-0 pointer-fine:group-focus-within/entry:opacity-100 pointer-fine:group-hover/entry:opacity-100 has-[[aria-expanded=true]]:opacity-100'
          )}
        >
          {menu}
        </CardActionsMenu>
      )}
    </span>
  );
  return (
    <li>
      {href ? (
        <InteractiveCard
          href={href}
          label={title}
          onActivate={(event) => followInApp(event, href, onNavigate)}
          className={cn('group/entry', entryRowLink)}
        >
          {content}
        </InteractiveCard>
      ) : (
        <div className={entryRow}>{content}</div>
      )}
    </li>
  );
}
