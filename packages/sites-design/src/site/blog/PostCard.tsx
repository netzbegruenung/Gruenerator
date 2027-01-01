/** @jsxRuntime automatic @jsxImportSource react */
import { type PublicSitePost, type SupportedLocale } from '@gruenerator/contracts';
import { createElement } from 'react';

import { postKicker } from '../../model/blog.js';
import { type SiteImageSlot, siteImageAttrs } from '../../model/images.js';
import { type SiteGround } from '../../model/grounds.js';
import { SiteImage } from '../SiteImage.js';

/**
 * How an article teaser sits: `lead` the first of the overview (picture beside the text), `grid`
 * a tile of the overview, `card` a card on the block's ground, `row` a small picture beside the
 * text (the block with two columns).
 */
export type PostCardLayout = 'lead' | 'grid' | 'card' | 'row';

const KICKER =
  'site:text-[0.8125rem] site:font-[800] site:uppercase site:tracking-[0.06em] site:text-accent';

const LAYOUT: Record<
  PostCardLayout,
  {
    link: string;
    /** The link without a picture: the layouts that put the picture beside the text stack. */
    textOnly?: string;
    image: string;
    slot: SiteImageSlot;
    text: string;
    title: string;
  }
> = {
  lead: {
    link: 'site:grid site:gap-6 site:md:grid-cols-2 site:md:items-center site:md:gap-10',
    textOnly: 'site:block site:max-w-[48rem]',
    image: 'site:aspect-[3/2] site:rounded-card',
    slot: 'aside',
    text: 'site:flex site:flex-col site:gap-3',
    title: 'site:text-[clamp(1.75rem,1.4rem+1.4vw,2.25rem)] site:leading-[1.15]',
  },
  grid: {
    link: 'site:flex site:flex-col site:gap-3',
    image: 'site:aspect-[3/2] site:rounded-card',
    slot: 'card',
    text: 'site:flex site:flex-col site:gap-2',
    title: 'site:text-h3 site:leading-[1.25]',
  },
  card: {
    link: 'site:flex site:h-full site:flex-col site:overflow-hidden site:rounded-card',
    image: 'site:aspect-[3/2]',
    slot: 'card',
    text: 'site:flex site:flex-col site:gap-2 site:p-5',
    title: 'site:text-h3 site:leading-[1.25]',
  },
  row: {
    link: 'site:grid site:grid-cols-[minmax(0,7rem)_minmax(0,1fr)] site:items-center site:gap-5 site:md:grid-cols-[minmax(0,12.5rem)_minmax(0,1fr)]',
    textOnly: 'site:block',
    image: 'site:aspect-square site:rounded-card',
    slot: 'card',
    text: 'site:flex site:flex-col site:gap-2',
    title: 'site:text-h3 site:leading-[1.25]',
  },
};

export function PostCard({
  post,
  href,
  layout,
  heading,
  locale,
  ground,
  readMore,
}: {
  post: PublicSitePost;
  href: string;
  layout: PostCardLayout;
  heading: 'h2' | 'h3';
  locale: SupportedLocale;
  /** The card's own ground (`card` only). */
  ground?: SiteGround;
  /** The „Weiterlesen“ line (`lead` only). */
  readMore?: string;
}) {
  const style = LAYOUT[layout];
  const hasImage = siteImageAttrs(post.coverImage, style.slot) !== null;
  const link = hasImage ? style.link : (style.textOnly ?? style.link);
  const showExcerpt = layout !== 'card' && post.excerpt.trim() !== '';
  return (
    <a
      href={href}
      {...(ground ? { 'data-ground': ground } : {})}
      className={`${link} site:text-ink site:no-underline site:group`}
    >
      <SiteImage
        url={post.coverImage}
        slot={style.slot}
        focus={post.coverImageFocus}
        className={style.image}
        creditLinks={false}
      />
      <div className={style.text}>
        <span className={KICKER}>{postKicker(post, locale)}</span>
        {createElement(
          heading,
          {
            className: `${style.title} site:font-[800] site:text-heading site:hyphens-manual site:break-words site:group-hover:underline site:underline-offset-4`,
          },
          post.title
        )}
        {showExcerpt && <p className="site:text-small site:md:text-body">{post.excerpt}</p>}
        {readMore && (
          <span aria-hidden="true" className="site:font-[800] site:text-link">
            {`${readMore} →`}
          </span>
        )}
      </div>
    </a>
  );
}
