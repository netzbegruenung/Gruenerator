import { Button, cn } from '@gruenerator/ui';

import { Bone } from '@/components/dashboard/Bone';
import { DASH_CARD } from '@/components/dashboard/dashboardStyles';

const TILE = cn('flex min-w-0 flex-col gap-3 rounded-[20px] px-5 py-5 min-[761px]:px-8', DASH_CARD);

export function TileSkeleton() {
  return (
    <section aria-busy className={cn(TILE, 'min-h-[142px]')}>
      <Bone className="h-7 w-32" />
      <Bone className="h-4 w-full" />
      <Bone className="h-4 w-4/5" />
    </section>
  );
}

export function FriendUnavailable({
  text,
  onRetry,
  className,
}: {
  text: string;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <section className={cn(TILE, 'items-start', className)}>
      <p role="status" className="m-0 text-base">
        {text}
      </p>
      <Button type="button" variant="brand-outline" size="brand" onClick={onRetry}>
        Nochmal versuchen
      </Button>
    </section>
  );
}
