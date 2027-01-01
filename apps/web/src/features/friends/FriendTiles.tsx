import { type FriendId } from '@gruenerator/contracts';
import { useFriends } from '@gruenerator/shared/hooks';
import { type ReactNode, type Ref, useState } from 'react';

import { FriendTile } from './FriendTile';
import { FriendUnavailable, TileSkeleton } from './FriendTileStates';
import { type FriendGesture } from './useFriendMotion';

const ORDER: readonly FriendId[] = ['assistenz', 'social'];

/** Die Kacheln von Groala und Soli. Nennt der Server keinen Friend, bleibt die Stelle leer. */
export function FriendTiles({
  ref,
  gesture,
  onOpenChange,
}: {
  ref?: Ref<HTMLDivElement>;
  gesture: FriendGesture | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: friends, isError, refetch } = useFriends();
  const [openIds, setOpenIds] = useState<readonly FriendId[]>([]);

  const toggle = (id: FriendId) => {
    const next = openIds.includes(id) ? openIds.filter((x) => x !== id) : [...openIds, id];
    setOpenIds(next);
    onOpenChange(next.length > 0);
  };

  let tiles: ReactNode;
  if (friends) {
    const shown = ORDER.filter((id) => friends.some((friend) => friend.id === id));
    if (shown.length === 0) return null;
    tiles = shown.map((id) => (
      <FriendTile
        key={id}
        friendId={id}
        open={openIds.includes(id)}
        onToggle={() => toggle(id)}
        gesture={gesture}
      />
    ));
  } else if (isError) {
    return (
      <FriendUnavailable
        text="Groala und Soli sind gerade nicht erreichbar."
        onRetry={() => void refetch()}
      />
    );
  } else {
    tiles = ORDER.map((id) => <TileSkeleton key={id} />);
  }

  // Der Abstand nach oben ist der Platz, in dem die Figuren stehen.
  return (
    <div
      ref={ref}
      className="relative z-[2] mt-12 grid grid-cols-1 items-start gap-x-4 gap-y-28 min-[761px]:mt-[144px] min-[761px]:grid-cols-2"
    >
      {tiles}
    </div>
  );
}
