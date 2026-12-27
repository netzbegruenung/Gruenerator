import { Skeleton } from '@gruenerator/ui';

/**
 * The page while its code loads. `routes.ts` pulls this into the entry, so it must not import
 * the calendar. It mirrors the layout of `CalendarPage`; adjust it when that one changes.
 */
export function CalendarPageSkeleton() {
  return (
    <div aria-busy className="flex h-dvh flex-col gap-4 bg-background p-4 max-md:p-2 max-md:pt-4">
      <div className="flex justify-between gap-2">
        <Skeleton className="h-12 w-44 rounded-full" />
        <Skeleton className="h-11 w-28 rounded-full" />
      </div>
      <div className="flex min-h-0 flex-1 gap-4">
        <div className="flex w-60 shrink-0 flex-col gap-4 max-lg:hidden">
          <Skeleton className="h-60 w-full" />
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-6 w-36" />
        </div>
        <Skeleton className="min-w-0 flex-1 rounded-lg" />
      </div>
    </div>
  );
}
