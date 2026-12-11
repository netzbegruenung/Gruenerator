import {
  buildSitePreviewSnapshot,
  siteDraftToSnapshotSource,
  siteHeroLayoutSchema,
  type SiteHeroLayout,
} from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import { ToggleGroup, ToggleGroupItem } from '@gruenerator/ui';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';

import { useDraft } from '../../draft/SiteDraftContext';
import { SitePreviewFrame } from '../../preview/SitePreviewFrame';
import { useAuth } from '../../SitesContext';

export const HERO_LAYOUT_LABELS: Record<SiteHeroLayout, string> = {
  portrait: 'Porträt',
  vollbild: 'Vollbild',
  karte: 'Karte',
};

/** The page width the top of the page renders at before it is scaled down to the card. */
const VIEWPORT = 1200;

/**
 * The top of the person's own page in one layout: header and hero with their name, claim and
 * photo, scaled to the card. Hidden from assistive tech; the card's label names the layout.
 */
function HeroThumbnail({ layout, tall }: { layout: SiteHeroLayout; tall: boolean }) {
  const locale = useAuth().user?.locale ?? 'de-DE';
  // Only what the top of the page shows: the site fields and the home page's hero. The draft
  // store keeps unchanged objects, so edits to other blocks or pages leave this selection equal
  // and the three previews do not rebuild.
  const top = useDraft(({ pages, ...site }) => {
    const home = pages[0]!;
    return {
      ...site,
      homeId: home.id,
      homeSlug: home.slug,
      homeTitle: home.title,
      hero: home.blocks.find((block) => block.type === 'hero'),
    };
  });
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const element = box.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const resize = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    resize.observe(element);
    return () => resize.disconnect();
  }, []);

  const snapshot = useMemo(() => {
    const { homeId, homeSlug, homeTitle, hero, ...site } = top;
    const blocks = hero ? [{ ...hero, layout }] : [];
    const pages = [{ id: homeId, slug: homeSlug, title: homeTitle, blocks }];
    return buildSitePreviewSnapshot(siteDraftToSnapshotSource({ ...site, pages }, null), locale);
  }, [top, layout, locale]);

  return (
    <div
      ref={box}
      aria-hidden="true"
      inert
      className={cn(
        'pointer-events-none relative w-full overflow-hidden rounded-sm bg-white',
        tall ? 'aspect-[4/3]' : 'aspect-[3/4]'
      )}
    >
      {width > 0 && (
        <div
          style={{ width: VIEWPORT, transform: `scale(${width / VIEWPORT})` }}
          className="origin-top-left"
        >
          <SitePreviewFrame
            snapshot={snapshot}
            handle="vorschau"
            title=""
            className="block h-[1600px] w-full border-0"
          />
        </div>
      )}
    </div>
  );
}

/**
 * Portrait, full photo or card, each shown as the top of the person's own page. A radio group:
 * arrow keys move between the layouts.
 */
export function HeroLayoutPicker({
  value,
  onChange,
  labelledBy,
  large = false,
}: {
  value: SiteHeroLayout;
  onChange: (layout: SiteHeroLayout) => void;
  labelledBy: string;
  /** In the chooser after creating a site: wider cards. */
  large?: boolean;
}) {
  return (
    <ToggleGroup
      type="single"
      value={value}
      onValueChange={(next) => {
        const parsed = siteHeroLayoutSchema.safeParse(next);
        if (parsed.success) onChange(parsed.data);
      }}
      variant="outline"
      aria-labelledby={labelledBy}
      className="grid w-full grid-cols-3 gap-2"
    >
      {siteHeroLayoutSchema.options.map((option) => (
        <ToggleGroupItem
          key={option}
          value={option}
          className="h-auto flex-col items-stretch gap-1.5 p-1.5 data-[state=on]:ring-2 data-[state=on]:ring-primary-500"
        >
          <HeroThumbnail layout={option} tall={large} />
          <span className="text-sm font-medium">{HERO_LAYOUT_LABELS[option]}</span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
