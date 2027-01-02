import { SectionHeader, Skeleton } from '@gruenerator/ui';
import { type Ref, useState } from 'react';

import { useGridColumns } from '../../../hooks/useGridColumns';

import { ARBEITEN_GRID } from './arbeitenGrid';

export const collapsedRows = (columns: number) => (columns <= 2 ? 2 : 1);

/** The cards of „Zuletzt" while the list loads. */
export function RecentsSkeletonGrid({
  columns,
  ref,
}: {
  columns: number;
  ref: Ref<HTMLDivElement>;
}) {
  return (
    <div ref={ref} className={ARBEITEN_GRID}>
      {Array.from({ length: columns * collapsedRows(columns) }, (_, i) => (
        <div
          key={i}
          className="rounded-[14px] border border-grey-200/80 dark:border-grey-700/60 overflow-hidden"
        >
          <Skeleton className="h-[128px] rounded-none sm:h-[210px]" />
          <div className="px-3 py-2.5 sm:px-4 sm:py-3.5">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-4 w-3/4 mt-1.5" />
            <Skeleton className="h-3 w-1/2 mt-1.5" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Holds the place of „Zuletzt" while its code loads. Without it the section
 * pushed everything below it out of view when it arrived (CLS 0.2 on phones).
 */
export function RecentsSkeleton() {
  const [grid, setGrid] = useState<HTMLDivElement | null>(null);
  const columns = useGridColumns(grid) || 2;
  return (
    <section aria-label="Zuletzt" aria-busy="true" className="flex flex-col">
      {/* The size of the „Neu erstellen" button, which sets the row's height. */}
      <SectionHeader title="Zuletzt" actions={<span aria-hidden className="size-9" />} />
      <RecentsSkeletonGrid columns={columns} ref={setGrid} />
    </section>
  );
}
