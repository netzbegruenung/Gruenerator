/** @jsxRuntime automatic @jsxImportSource react */
import { type PublicSitePost, type PublishedSiteSnapshot } from '@gruenerator/contracts';

import { formatPostDay } from '../../model/blog.js';
import { siteCopy } from '../../model/copy.js';
import { type FormatLink, formatLinks, type SiteFormatArticles } from '../../model/format.js';
import { SiteImage } from '../SiteImage.js';

import { BikeDrawing, HousesDrawing, TreesDrawing } from './articleDrawings.js';
import { type FormatDesignProps, FormatPage, type FormatTone } from './FormatPage.js';
import {
  ChannelIcons,
  ChevronIcon,
  type LinkRow,
  linkRows,
  ShareButton,
  ThemeList,
  ThemesTitle,
} from './LinksParts.js';
import { SiteName } from './SiteName.js';

/** The page, the cards on it and the second of the two links below the articles. */
const TONES = {
  hell: { page: 'sand', card: 'weiss', second: 'tanne' },
  leuchtend: { page: 'eukalyptus', card: 'nebel', second: 'nebel' },
  dunkel: { page: 'tanne', card: 'dunkelgruen', second: 'dunkelgruen' },
} as const satisfies Record<PublishedSiteSnapshot['variant'], Record<string, FormatTone>>;

const LIFT =
  'site:motion-safe:transition-transform site:motion-safe:duration-[180ms] site:motion-safe:hover:-translate-y-0.5';
// Inside the area: a card's focus colour does not reach 3:1 on the page around it.
const INSET = 'site:focus-visible:outline-offset-[-6px]';
const PILL =
  'site:flex site:min-h-15 site:items-center site:justify-center site:rounded-[1.875rem] site:px-6 site:py-3 site:text-center site:break-words';

function Row({
  snapshot,
  row,
  main,
  card,
}: {
  snapshot: PublishedSiteSnapshot;
  row: LinkRow;
  main: boolean;
  card: FormatTone;
}) {
  if ('link' in row) {
    const { href, label, field } = row.link;
    return (
      <a
        href={href}
        data-field={field}
        {...(main ? {} : { 'data-format-tone': card })}
        className={`${PILL} ${LIFT} ${main ? 'site:bg-action site:font-[700] site:text-action-ink' : INSET}`}
      >
        {label}
      </a>
    );
  }
  return (
    <div data-format-tone={card} className="site:rounded-[1.875rem]">
      <details className="site:group">
        <summary
          className={`site-format-summary site:relative site:cursor-pointer site:px-14 ${PILL} ${INSET}`}
        >
          <ThemesTitle snapshot={snapshot} themes={row.themes} />
          <ChevronIcon className="site:absolute site:end-6 site:size-5 site:group-open:rotate-180" />
        </summary>
        <div className="site:px-6 site:pb-5 site:text-center">
          <ThemeList snapshot={snapshot} themes={row.themes} />
        </div>
      </details>
    </div>
  );
}

const SMALL_DRAWINGS = [TreesDrawing, HousesDrawing];

/** The newest article large, the two before it small, then the overview and two fixed links. */
function Articles({
  snapshot,
  articles,
  links,
  card,
  second,
}: {
  snapshot: PublishedSiteSnapshot;
  articles: SiteFormatArticles;
  links: FormatLink[];
  card: FormatTone;
  second: FormatTone;
}) {
  const [newest, ...older] = articles.posts.slice(0, 3) as [PublicSitePost, ...PublicSitePost[]];
  const day = (post: PublicSitePost) =>
    formatPostDay(post.publishedAt, snapshot.locale, new Date());
  const today = day(newest);
  return (
    <div data-live="" className="site:contents">
      <a
        href={articles.postHref(newest.slug)}
        data-format-tone={card}
        className={`site:flex site:flex-col site:overflow-hidden site:min-[53.75rem]:self-start site:rounded-[1.75rem] ${LIFT} ${INSET}`}
      >
        {newest.coverImage ? (
          <SiteImage
            url={newest.coverImage}
            slot="card"
            focus={newest.coverImageFocus}
            creditLinks={false}
            className="site:h-49 site:shrink-0 site:min-[53.75rem]:h-85"
          />
        ) : (
          <BikeDrawing className="site:h-49 site:w-full site:shrink-0 site:min-[53.75rem]:h-85" />
        )}
        <span className="site:flex site:flex-col site:gap-2 site:px-5.5 site:pt-4.5 site:pb-5.5">
          <span className="site:text-small site:font-[700] site:text-accent">
            {`Neu im Blog, ${today === 'Heute' ? 'heute' : today}`}
          </span>
          <span className="site:font-heading site:text-[1.6875rem] site:leading-[1.12] site:font-[700] site:tracking-[-0.02em] site:break-words site:hyphens-auto site:min-[53.75rem]:text-[2.5rem]">
            {newest.title}
          </span>
        </span>
      </a>
      <div className="site:flex site:flex-col site:gap-3">
        {older.length > 0 && (
          <ul className="site:flex site:flex-col site:gap-3">
            {older.map((post, i) => {
              const Drawing = SMALL_DRAWINGS[i]!;
              return (
                <li key={post.slug}>
                  <a
                    href={articles.postHref(post.slug)}
                    data-format-tone={card}
                    className={`site:flex site:items-center site:gap-4 site:rounded-[1.5rem] site:p-2.5 ${INSET}`}
                  >
                    {post.coverImage ? (
                      <SiteImage
                        url={post.coverImage}
                        slot="card"
                        focus={post.coverImageFocus}
                        creditLinks={false}
                        className="site:size-20 site:shrink-0 site:rounded-[1rem]"
                      />
                    ) : (
                      <Drawing className="site:size-20 site:shrink-0 site:rounded-[1rem]" />
                    )}
                    <span className="site:flex site:min-w-0 site:flex-col site:gap-1">
                      <span className="site:text-body site:leading-[1.25] site:font-[700] site:text-balance site:break-words site:hyphens-auto">
                        {post.title}
                      </span>
                      <span className="site:text-small">{day(post)}</span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
        <a
          href={articles.indexHref}
          className="site:flex site:min-h-12 site:items-center site:justify-center site:text-[1.0625rem] site:font-[700]"
        >
          {siteCopy(snapshot.locale).allPosts}
        </a>
        {links.length > 0 && (
          <ul className="site:grid site:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] site:gap-3">
            {links.slice(0, 2).map(({ id, href, label, field }, i) => (
              <li key={id} className="site:flex">
                <a
                  href={href}
                  data-field={field}
                  {...(i === 0 ? {} : { 'data-format-tone': second })}
                  className={`site:flex site:min-h-14 site:min-w-0 site:grow site:items-center site:justify-center site:rounded-[1.75rem] site:px-4 site:py-2 site:text-center site:text-[1.0625rem] site:font-[700] site:break-words site:hyphens-auto ${i === 0 ? 'site:bg-action site:text-action-ink' : INSET}`}
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function LinksKlar({ snapshot, links, data }: FormatDesignProps<'links'>) {
  const tones = TONES[snapshot.variant];
  const tagline = snapshot.tagline.trim();
  const rows = linkRows(snapshot);
  const columns =
    rows.length > 0
      ? 'site:min-[53.75rem]:grid site:min-[53.75rem]:max-w-[65rem] site:min-[53.75rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] site:min-[53.75rem]:content-center site:min-[53.75rem]:items-center site:min-[53.75rem]:gap-[5.5rem] site:min-[53.75rem]:px-12 site:min-[53.75rem]:pt-18'
      : '';
  const start = rows.length > 0;

  if (data.articles && data.articles.posts.length > 0) {
    return (
      <FormatPage snapshot={snapshot} links={links} design="links-klar" tone={tones.page}>
        <div
          // One article alone has nothing to stand beside it.
          className={`site:mx-auto site:flex site:w-full site:max-w-[30rem] site:grow site:flex-col site:content-start site:gap-5 site:px-4 site:pt-7 site:min-[53.75rem]:gap-y-7 site:min-[53.75rem]:pt-12 ${data.articles.posts.length > 1 ? 'site:min-[53.75rem]:grid site:min-[53.75rem]:max-w-[70rem] site:min-[53.75rem]:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] site:min-[53.75rem]:gap-x-8 site:min-[53.75rem]:px-12' : 'site:min-[53.75rem]:max-w-[40rem]'}`}
        >
          <header className="site:flex site:flex-wrap site:items-center site:gap-x-3.5 site:gap-y-1 site:px-1 site:min-[53.75rem]:col-span-2">
            {snapshot.profile_image !== '' && (
              <SiteImage
                url={snapshot.profile_image}
                slot="portrait"
                field="profile_image"
                focus={snapshot.sections.profileImageFocus}
                className="site:size-16 site:shrink-0 site:rounded-pill"
              />
            )}
            <div className="site:min-w-40 site:flex-1">
              <SiteName
                title={snapshot.site_title}
                face="heading"
                joined
                className="site:[--site-name:1.5625rem] site:leading-[1.15] site:tracking-[-0.02em]"
              />
              {tagline !== '' && (
                <p
                  data-field="tagline"
                  className="site:mt-0.5 site:text-body site:leading-[1.35] site:break-words"
                >
                  {tagline}
                </p>
              )}
            </div>
            <div className="site:flex site:max-w-full site:items-center">
              <ShareButton snapshot={snapshot} url={data.canonicalUrl} />
              <ChannelIcons snapshot={snapshot} />
            </div>
          </header>
          <Articles
            snapshot={snapshot}
            articles={data.articles}
            links={formatLinks(snapshot)}
            card={tones.card}
            second={tones.second}
          />
        </div>
      </FormatPage>
    );
  }

  return (
    <FormatPage snapshot={snapshot} links={links} design="links-klar" tone={tones.page}>
      <div className="site:relative site:flex site:grow site:flex-col">
        <div className="site:absolute site:end-3 site:top-3 site:flex site:items-center site:gap-1">
          <ShareButton snapshot={snapshot} url={data.canonicalUrl} />
        </div>
        <div
          className={`site:mx-auto site:flex site:w-full site:max-w-[28.75rem] site:grow site:flex-col site:gap-8 site:px-6 site:pt-16 site:pb-6 ${columns}`}
        >
          <header
            className={`site:flex site:flex-col site:items-center site:text-center ${start ? 'site:min-[53.75rem]:items-start site:min-[53.75rem]:text-start' : ''}`}
          >
            {snapshot.profile_image !== '' && (
              <SiteImage
                url={snapshot.profile_image}
                slot="portrait"
                field="profile_image"
                focus={snapshot.sections.profileImageFocus}
                className={`site:mb-5 site:size-29 site:rounded-pill ${start ? 'site:min-[53.75rem]:size-52' : ''}`}
              />
            )}
            <SiteName
              title={snapshot.site_title}
              face="heading"
              joined
              className={`site:[--site-name:2rem] site:leading-[1.08] site:tracking-[-0.025em] ${start ? 'site:min-[53.75rem]:[--site-name:3.25rem]' : ''}`}
            />
            {tagline !== '' && (
              <p
                data-field="tagline"
                className="site:mt-2 site:max-w-full site:text-[1.0625rem] site:leading-[1.45] site:break-words"
              >
                {tagline}
              </p>
            )}
            <ChannelIcons
              snapshot={snapshot}
              className={`site:mt-3.5 site:justify-center ${start ? 'site:min-[53.75rem]:-ms-3 site:min-[53.75rem]:justify-start' : ''}`}
            />
          </header>
          {rows.length > 0 && (
            <ul data-links="" className="site:flex site:flex-col site:gap-3">
              {rows.map((row, i) => (
                <li key={row.id}>
                  <Row
                    snapshot={snapshot}
                    row={row}
                    main={i === 0 && 'link' in row}
                    card={tones.card}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </FormatPage>
  );
}
