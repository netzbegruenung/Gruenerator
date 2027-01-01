import { Badge, cn } from '@gruenerator/ui';

import { DASH_PAGE_TITLE } from '@/components/dashboard/DashboardPage';

/** „Grünerator Friends" mit dem gemalten Zweig unter „Friends". Auch im Routen-Fallback. */
export function FriendsTitle() {
  return (
    <div className="flex flex-col items-center gap-x-5 gap-y-4 min-[761px]:grid min-[761px]:grid-cols-[1fr_auto_1fr]">
      <h1
        className={cn(
          DASH_PAGE_TITLE,
          'text-center min-[761px]:col-start-2 text-[clamp(42px,5.4vw,66px)] leading-[1.08]'
        )}
      >
        Grünerator <br className="min-[761px]:hidden" />
        <span className="relative inline-block text-(--dash-mg)">
          Friends
          <svg
            viewBox="0 0 230 26"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="absolute bottom-[-0.2em] left-0 h-[0.3em] w-full overflow-visible"
          >
            <path
              d="M4 17C52 8 118 6 214 13"
              fill="none"
              stroke="currentColor"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <path d="M206 12C207 3 216 0 226 2C225 11 217 15 206 12Z" fill="currentColor" />
            <path d="M190 12C193 20 201 24 210 21C208 14 200 10 190 12Z" fill="currentColor" />
          </svg>
        </span>
      </h1>
      {/* In der dritten Spalte, damit der Name allein in der Mitte steht. */}
      <Badge variant="outline" className="text-sm min-[761px]:justify-self-start">
        Testphase
      </Badge>
    </div>
  );
}
