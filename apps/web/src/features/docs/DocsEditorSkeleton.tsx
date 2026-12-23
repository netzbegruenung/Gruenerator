import {
  FloatingEditorHeader,
  FloatingPill,
  PillButton,
} from '@gruenerator/shared/components/EditorChrome';
import { Skeleton } from '@gruenerator/ui';
import { FiArrowLeft } from 'react-icons/fi';

/** Text lines where the document will stand; same column and top padding as the page. */
export function DocLinesSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[720px] px-6">
      <p className="sr-only">Dokument wird geladen</p>
      <Skeleton className="mb-md h-8 w-3/5" />
      <Skeleton className="mb-sm h-4 w-full" />
      <Skeleton className="mb-sm h-4 w-11/12" />
      <Skeleton className="mb-sm h-4 w-full" />
      <Skeleton className="mb-lg h-4 w-3/5" />
      <Skeleton className="mb-sm h-4 w-full" />
      <Skeleton className="mb-sm h-4 w-5/6" />
      <Skeleton className="h-4 w-2/5" />
    </div>
  );
}

/**
 * The text editor before its document is there: the same floating header and text column, so
 * nothing moves when the document lands. `onBack` only where the header has a back button.
 */
export function DocsEditorSkeleton({ header, onBack }: { header: boolean; onBack?: () => void }) {
  return (
    <div className="relative h-full overflow-hidden bg-background pt-[88px]">
      {header && (
        <FloatingEditorHeader
          start={
            <FloatingPill className="min-w-0">
              {onBack && (
                <PillButton aria-label="Zurück" onClick={onBack}>
                  <FiArrowLeft />
                </PillButton>
              )}
              <Skeleton className="mx-3 h-4 w-32" />
            </FloatingPill>
          }
          end={
            <FloatingPill>
              <Skeleton className="mx-1 size-8 rounded-full" />
            </FloatingPill>
          }
        />
      )}
      <DocLinesSkeleton />
    </div>
  );
}
