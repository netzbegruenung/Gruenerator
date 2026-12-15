import {
  buildSitePreviewSnapshot,
  type PublishedSiteSnapshot,
  siteDraftToSnapshotSource,
  type SupportedLocale,
} from '@gruenerator/contracts';
import { SAMPLE_POSTS } from '@gruenerator/sites-design';
import { useMemo } from 'react';

import { ImageUpload } from '../components/editor/common/ImageUpload';
import { HERO_LAYOUT_OPTIONS } from '../editor/hero/HeroLayoutPicker';
import { liveSiteDraft } from '../generation/liveDraft';
import { DesignChoiceGroup } from '../preview/DesignChoiceGroup';
import { ScaledSitePreview } from '../preview/ScaledSitePreview';

import { BLOG_DESIGNS, type SiteDesign, withSiteDesign } from './siteDesign';

/**
 * The page the previews show before any text is written: the person's name, sample lines in the
 * other blocks (filled in by the same builder as the live page) and their photo, if chosen.
 */
function useSamplePage(name: string, photo: string) {
  return useMemo(() => {
    const draft = liveSiteDraft(
      {
        hero: { heading: name || 'Dein Name', text: 'Hier steht, wofür du dich einsetzt.' },
        about: { title: 'Über mich', content: 'Ein paar Sätze über dich und deine Arbeit.' },
        contact: { title: 'Kontakt' },
      },
      ''
    );
    return { ...draft, profile_image: photo };
  }, [name, photo]);
}

type SamplePage = ReturnType<typeof useSamplePage>;

function previewOf(
  page: SamplePage,
  design: SiteDesign,
  locale: SupportedLocale,
  withoutHero: boolean
): PublishedSiteSnapshot {
  const site = { ...page, pages: withSiteDesign(page.pages, design, () => 'vorschau') };
  const snapshot = buildSitePreviewSnapshot(siteDraftToSnapshotSource(site, null), locale);
  if (!withoutHero) return snapshot;
  // The blog cards show the block the choice changes right under the header: „Neueste Artikel“
  // (on the page it sits before the contact block), or without a blog the page's next block.
  const pages = snapshot.sections.pages.map((entry, i) => {
    if (i !== 0) return entry;
    const posts = entry.blocks.filter((block) => block.type === 'posts');
    const rest = entry.blocks.filter((block) => block.type !== 'hero' && block.type !== 'posts');
    return { ...entry, blocks: [...posts, ...rest] };
  });
  return { ...snapshot, sections: { ...snapshot.sections, pages } };
}

/**
 * One card's page; rebuilt only when what it shows changes. The top cards show the hero, the
 * blog cards the block under the header (with the chosen top, so both groups match).
 */
function DesignPreview({
  page,
  locale,
  part,
  heroLayout,
  blog,
}: SiteDesign & { page: SamplePage; locale: SupportedLocale; part: 'top' | 'blog' }) {
  const snapshot = useMemo(
    () => previewOf(page, { heroLayout, blog }, locale, part === 'blog'),
    [page, heroLayout, blog, locale, part]
  );
  return (
    <ScaledSitePreview
      snapshot={snapshot}
      aspectClassName="aspect-[4/3]"
      {...(blog !== 'none' ? { latestPosts: SAMPLE_POSTS } : {})}
    />
  );
}

/** The choices of the wizard's step „Wie soll deine Seite aussehen?“, each shown as a page. */
export function DesignPicker({
  name,
  locale,
  design,
  onDesignChange,
  photo,
  onPhotoChange,
}: {
  name: string;
  locale: SupportedLocale;
  design: SiteDesign;
  onDesignChange: (design: SiteDesign) => void;
  photo: string;
  onPhotoChange: (url: string) => void;
}) {
  const page = useSamplePage(name, photo);

  return (
    <div className="space-y-8">
      <section className="space-y-3" aria-labelledby="design-top">
        <div className="flex items-start gap-4">
          <div className="w-28 shrink-0">
            <ImageUpload value={photo} onChange={onPhotoChange} placeholder="Foto" size="fill" />
          </div>
          <div>
            <h3 id="design-top" className="m-0 text-base font-semibold text-foreground">
              Oben auf der Seite
            </h3>
            <p className="m-0 text-sm text-grey-600 dark:text-grey-400">
              Vollbild und Karte wirken am besten mit einem Foto.
            </p>
          </div>
        </div>
        <DesignChoiceGroup
          options={HERO_LAYOUT_OPTIONS}
          value={design.heroLayout}
          onChange={(heroLayout) => onDesignChange({ ...design, heroLayout })}
          labelledBy="design-top"
          preview={(heroLayout) => (
            <DesignPreview
              page={page}
              locale={locale}
              part="top"
              heroLayout={heroLayout}
              blog="none"
            />
          )}
        />
      </section>
      <section className="space-y-3" aria-labelledby="design-blog">
        <div>
          <h3 id="design-blog" className="m-0 text-base font-semibold text-foreground">
            Blog
          </h3>
          <p className="m-0 text-sm text-grey-600 dark:text-grey-400">
            Im Blog schreibst du Artikel. Die neuesten stehen auf deiner Startseite, sobald du den
            ersten veröffentlichst. Die Vorschau zeigt Beispielartikel.
          </p>
        </div>
        <DesignChoiceGroup
          options={BLOG_DESIGNS}
          value={design.blog}
          onChange={(blog) => onDesignChange({ ...design, blog })}
          labelledBy="design-blog"
          preview={(blog) => (
            <DesignPreview
              page={page}
              locale={locale}
              part="blog"
              heroLayout={design.heroLayout}
              blog={blog}
            />
          )}
        />
      </section>
    </div>
  );
}
