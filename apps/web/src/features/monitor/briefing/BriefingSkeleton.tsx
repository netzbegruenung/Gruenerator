import { cn } from '@gruenerator/ui';

import { Bone } from '@/components/dashboard/Bone';
import { DashboardPage } from '@/components/dashboard/DashboardPage';
import { DASH_CARD } from '@/components/dashboard/dashboardStyles';
import { FriendsTitle } from '@/features/friends/FriendsTitle';

// Routen-Fallback von /friends. Importarm mit Absicht: `routes.ts` zieht dieses Modul in
// den Entry, die Ansicht mit ihren Karten (`BriefingView`) gehört in den Routen-Chunk.
// Form und Kartenmaße spiegeln `BriefingCard`/`BriefingRow`; bei Änderungen dort nachziehen.

function SkeletonCard() {
  return (
    <section
      aria-busy
      className={cn(
        'flex min-h-48 min-w-0 flex-[1_1_340px] flex-col gap-[clamp(18px,2.5vw,24px)] rounded-[20px] px-[clamp(20px,3vw,32px)] py-[clamp(22px,3vw,30px)]',
        DASH_CARD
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
      {/* Abstand und Spalten wie in `FriendTiles`: oben ist Platz für die Figuren. */}
      <div className="mt-12 grid grid-cols-1 gap-x-4 gap-y-28 min-[761px]:mt-[144px] min-[761px]:grid-cols-2">
        <Bone className="h-[142px] rounded-[20px]" />
        <Bone className="h-[142px] rounded-[20px]" />
      </div>
      <div className="flex flex-wrap items-stretch gap-4">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
      <div className="flex flex-wrap items-stretch gap-4">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
    </DashboardPage>
  );
}
