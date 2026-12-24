import { cn, useAnnouncement } from '@gruenerator/ui';

/** What went wrong, shown and read out once. */
export function ErrorText({ children, className }: { children: string; className?: string }) {
  useAnnouncement(children, 'assertive');
  return <p className={cn('m-0 text-red-700 dark:text-red-400', className)}>{children}</p>;
}
