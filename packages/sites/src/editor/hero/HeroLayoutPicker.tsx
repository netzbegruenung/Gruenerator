import {
  buildSitePreviewSnapshot,
  siteDraftToSnapshotSource,
  siteHeroLayoutSchema,
  type SiteHeroLayout,
} from '@gruenerator/contracts';
import { useMemo } from 'react';

import { useDraft } from '../../draft/SiteDraftContext';
import { useSiteLocale } from '../../hooks/useSite';
import { DesignChoiceGroup } from '../../preview/DesignChoiceGroup';
import { ScaledSitePreview } from '../../preview/ScaledSitePreview';

export const HERO_LAYOUT_LABELS: Record<SiteHeroLayout, string> = {
  portrait: 'Porträt',
  vollbild: 'Vollbild',
  karte: 'Karte',
  balken: 'Balken',
};

/**
 * The top of the person's own page in one layout: header and hero with their name, claim and
 * photo, scaled to the card. Hidden from assistive tech; the card's label names the layout.
 */
function HeroThumbnail({ layout }: { layout: SiteHeroLayout }) {
  const locale = useSiteLocale();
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
  const snapshot = useMemo(() => {
    const { homeId, homeSlug, homeTitle, hero, ...site } = top;
    const blocks = hero ? [{ ...hero, layout }] : [];
    const pages = [{ id: homeId, slug: homeSlug, title: homeTitle, blocks }];
    return buildSitePreviewSnapshot(siteDraftToSnapshotSource({ ...site, pages }, null), locale);
  }, [top, layout, locale]);

  return <ScaledSitePreview snapshot={snapshot} aspectClassName="aspect-[3/4]" />;
}

export const HERO_LAYOUT_OPTIONS = siteHeroLayoutSchema.options.map((value) => ({
  value,
  label: HERO_LAYOUT_LABELS[value],
}));

/** Portrait, full photo, card or bars, each shown as the top of the person's own page. */
export function HeroLayoutPicker({
  value,
  onChange,
  labelledBy,
}: {
  value: SiteHeroLayout;
  onChange: (layout: SiteHeroLayout) => void;
  labelledBy: string;
}) {
  return (
    <DesignChoiceGroup
      options={HERO_LAYOUT_OPTIONS}
      value={value}
      onChange={onChange}
      labelledBy={labelledBy}
      preview={(layout) => <HeroThumbnail layout={layout} />}
    />
  );
}
