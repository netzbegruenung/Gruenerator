import { cn } from '@gruenerator/ui';

import { CARD_FOOT, FRIEND_CARD, MAIN_BUTTON } from './friendStyles';

import { Bone } from '@/components/dashboard/Bone';

/** Der Platz einer Karte im Bereich, siehe `friendAreas`. */
type Area = 'messages' | 'main';

export function CardSkeleton({ area, className }: { area: Area; className: string }) {
  return (
    <section aria-busy style={{ gridArea: area }} className={cn(FRIEND_CARD, className)}>
      <Bone className="h-6 w-48 max-w-full" />
      <Bone className="h-4 w-full" />
      <Bone className="h-4 w-4/5" />
    </section>
  );
}

export function FriendUnavailable({
  text,
  onRetry,
  area,
  className,
}: {
  text: string;
  onRetry: () => void;
  area: Area;
  className: string;
}) {
  return (
    <section style={{ gridArea: area }} className={cn(FRIEND_CARD, className)}>
      <p role="status" className="m-0">
        {text}
      </p>
      <div className={CARD_FOOT}>
        <button type="button" className={MAIN_BUTTON} onClick={onRetry}>
          Nochmal versuchen
        </button>
      </div>
    </section>
  );
}
