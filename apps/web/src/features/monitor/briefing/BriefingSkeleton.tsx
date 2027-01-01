import { cn } from '@gruenerator/ui';

import { Bone } from '@/components/dashboard/Bone';
import { DashboardPage } from '@/components/dashboard/DashboardPage';
import { DASH_CARD } from '@/components/dashboard/dashboardStyles';
import { FriendsTitle } from '@/features/friends/FriendsTitle';

// Routen-Fallback von /friends. Importarm mit Absicht: `routes.ts` zieht dieses Modul in
// den Entry, die Ansicht mit ihren Karten (`BriefingView`) gehört in den Routen-Chunk.
// Form und Kartenmaße spiegeln `FRIEND_CARD` und `FriendArea`; bei Änderungen dort nachziehen.

function SkeletonCard({ className }: { className?: string }) {
  return (
    <section
      aria-busy
      className={cn(
        'flex min-h-48 min-w-0 flex-[1_1_310px] flex-col gap-3.5 rounded-[20px] px-[clamp(20px,2.4vw,32px)] py-[clamp(20px,2.4vw,30px)]',
        DASH_CARD,
        className
      )}
    >
      <Bone className="h-6 w-40" />
      <div className="flex flex-col gap-2.5">
        <Bone className="h-4 w-full" />
        <Bone className="h-4 w-4/5" />
        <Bone className="h-4 w-3/5" />
      </div>
    </section>
  );
}

/** Die ganze Seite im Ladezustand — Routen-Fallback von /friends. */
export function BriefingSkeleton() {
  return (
    <DashboardPage neutral aria-busy>
      <FriendsTitle />
      {/* Kopf mit Platz für die Figur, dann die Karten wie in `FriendArea`. */}
      <div>
        <div className="flex h-[118px] flex-col justify-end pb-4 md:h-[152px] md:pb-[22px]">
          <Bone className="h-11 w-44" />
        </div>
        <div className="flex flex-wrap gap-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </div>
    </DashboardPage>
  );
}
