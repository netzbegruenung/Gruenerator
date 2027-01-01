import { cn } from '@gruenerator/ui';
import { type ReactNode, type Ref } from 'react';

import { FriendFigure } from './FriendFigure';
import { type FriendPeek } from './useFriendMotion';

import { type BriefingCardId } from '@/features/monitor/briefing/BriefingCard';

/** Der Platz einer Karte. Hinter ihrem Rand lugt ab und zu ein Friend hervor. */
export function PeekSlot({
  ref,
  card,
  peek,
  stretch,
  onDismiss,
  children,
}: {
  ref: Ref<HTMLDivElement>;
  card: BriefingCardId;
  peek: FriendPeek | null;
  /** Neben der großen Karte: behält deren Höhe, auch wenn im Bereich eine Karte offen ist. */
  stretch: boolean;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const here = peek?.card === card ? peek : null;
  return (
    <div
      ref={ref}
      style={{ gridArea: card }}
      className={cn(
        'relative flex min-w-0 flex-[1_1_310px] @max-[640px]/friend:basis-full',
        stretch && '@min-[976px]/friend:self-stretch'
      )}
    >
      {here && (
        <div
          aria-hidden="true"
          className="friend-peek"
          data-card={card}
          data-leaving={here.leaving}
          onMouseEnter={onDismiss}
        >
          <FriendFigure friendId={here.friendId} pose="ruhe" />
        </div>
      )}
      {children}
      {here && (card === 'themen' || card === 'gruene') && (
        <div
          aria-hidden="true"
          className="friend-paws"
          data-card={card}
          data-leaving={here.leaving}
        >
          <i />
          <i />
        </div>
      )}
    </div>
  );
}
