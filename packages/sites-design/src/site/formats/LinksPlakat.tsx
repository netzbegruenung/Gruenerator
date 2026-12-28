/** @jsxRuntime automatic @jsxImportSource react */
import { type PublicSitePost, type PublishedSiteSnapshot } from '@gruenerator/contracts';

import { formatPostDay } from '../../model/blog.js';
import { siteCopy } from '../../model/copy.js';
import {
  type FormatLink,
  formatLinks,
  nameLines,
  type SiteFormatArticles,
} from '../../model/format.js';
import { type SiteLinks } from '../../model/paths.js';

import { type FormatDesignProps, FormatFooter, FormatPage, type FormatTone } from './FormatPage.js';
import {
  ArrowIcon,
  ChannelIcons,
  type LinkRow,
  linkRows,
  ShareButton,
  ThemeList,
  ThemesTitle,
} from './LinksParts.js';

/** The page, the colours its rows run through and, live, that of the fixed link. */
const TONES = {
  hell: { page: 'sand', rows: ['tanne', 'gruen', 'klee-hell', 'mint-hell'], link: 'mint' },
  leuchtend: { page: 'gruen', rows: ['sand', 'klee-hell', 'mint', 'tanne'], link: 'dunkelgruen' },
  dunkel: { page: 'tanne', rows: ['klee-hell', 'eukalyptus', 'gruen', 'sand'], link: 'mint' },
} as const satisfies Record<
  PublishedSiteSnapshot['variant'],
  {
    page: FormatTone;
    rows: readonly [FormatTone, FormatTone, FormatTone, FormatTone];
    link: FormatTone;
  }
>;
type Tones = (typeof TONES)[PublishedSiteSnapshot['variant']];

// Inside the row: its neighbours would cover an outline around it.
const INSET = 'site:focus-visible:outline-offset-[-6px]';
const ROW = `site:flex site:min-h-21 site:flex-auto site:items-center site:justify-between site:gap-4 site:px-5 site:py-3 site:font-display site:text-[2.375rem] site:leading-none site:min-[53.75rem]:min-h-30 site:min-[53.75rem]:px-12 site:min-[53.75rem]:text-[min(3.75rem,4.5vw)] ${INSET}`;
const BLOCK = `site:flex site:min-h-19 site:items-center site:px-5 site:font-display site:text-[1.75rem] site:leading-none site:break-words site:hyphens-auto ${INSET}`;
const LABEL = 'site:min-w-0 site:break-words site:hyphens-auto';
const ICON = 'site:size-8 site:shrink-0';

/** The name fills the poster: the longer its longest word, the smaller it is set. */
function nameSize(lines: readonly string[]): string {
  const longest = Math.max(
    0,
    ...lines.flatMap((line) => line.split(/[\s-]+/)).map((w) => w.length)
  );
  if (longest <= 8)
    return 'site:text-[clamp(4rem,27vw,6.5rem)] site:min-[53.75rem]:text-[min(13rem,16vw)]';
  if (longest <= 12)
    return 'site:text-[clamp(3rem,18vw,5rem)] site:min-[53.75rem]:text-[min(9rem,10vw)]';
  return 'site:text-[clamp(2.25rem,11vw,3.5rem)] site:min-[53.75rem]:text-[min(5.5rem,5.4vw)]';
}

function Row({
  snapshot,
  row,
  tone,
}: {
  snapshot: PublishedSiteSnapshot;
  row: LinkRow;
  tone: FormatTone;
}) {
  if ('link' in row) {
    const { href, label, field } = row.link;
    return (
      <a href={href} data-field={field} data-format-tone={tone} className={`site:group ${ROW}`}>
        <span className={LABEL}>{label}</span>
        <ArrowIcon
          className={`${ICON} site:motion-safe:transition-transform site:motion-safe:group-hover:translate-x-1.5`}
        />
      </a>
    );
  }
  return (
    <div data-format-tone={tone} className="site:flex site:flex-auto site:flex-col">
      <details className="site:group site:flex site:grow site:flex-col site:justify-center">
        <summary className={`site-format-summary site:cursor-pointer ${ROW}`}>
          <span className={LABEL}>
            <ThemesTitle snapshot={snapshot} themes={row.themes} />
          </span>
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            className={`${ICON} site:group-open:rotate-45`}
          >
            <path d="M12 4v16M4 12h16" />
          </svg>
        </summary>
        <div className="site:px-5 site:pb-6 site:min-[53.75rem]:px-12 site:min-[53.75rem]:pb-8">
          <ThemeList snapshot={snapshot} themes={row.themes} />
        </div>
      </details>
    </div>
  );
}

/** The newest article as the poster's main block, the two before it as rows. */
function Articles({
  snapshot,
  articles,
  link,
  tones,
}: {
  snapshot: PublishedSiteSnapshot;
  articles: SiteFormatArticles;
  link: FormatLink | undefined;
  tones: Tones;
}) {
  const [newest, ...older] = articles.posts.slice(0, 3) as [PublicSitePost, ...PublicSitePost[]];
  const day = (post: PublicSitePost) =>
    formatPostDay(post.publishedAt, snapshot.locale, new Date());
  const today = day(newest);
  return (
    <div data-live="" className="site:contents">
      <a
        href={articles.postHref(newest.slug)}
        data-format-tone={tones.rows[0]}
        className={`site:flex site:flex-auto site:flex-col site:justify-between site:gap-5 site:px-5 site:pt-5.5 site:pb-6 site:min-[53.75rem]:p-12 ${INSET}`}
      >
        <span className="site:text-[1.0625rem] site:font-[700] site:text-accent">
          {`Neu im Blog, ${today === 'Heute' ? 'heute' : today}`}
        </span>
        <span className="site:font-display site:text-[clamp(2.5rem,15vw,3.75rem)] site:leading-[0.92] site:break-words site:hyphens-auto site:min-[53.75rem]:text-[min(7.75rem,9vw)]">
          {newest.title}
        </span>
      </a>
      <div className="site:flex site:flex-col">
        {older.length > 0 && (
          <ul className="site:flex site:grow site:flex-col">
            {older.map((post, i) => (
              <li key={post.slug} className="site:flex site:flex-auto site:flex-col">
                <a
                  href={articles.postHref(post.slug)}
                  data-format-tone={tones.rows[i + 1]}
                  className={`site:flex site:flex-auto site:flex-col site:justify-center site:gap-2 site:px-5 site:py-4.5 site:min-[53.75rem]:px-10 site:min-[53.75rem]:py-7 ${INSET}`}
                >
                  <span className="site:text-body site:leading-[1.2] site:font-[700]">
                    {day(post)}
                  </span>
                  <span className="site:font-display site:text-[2rem] site:leading-none site:text-balance site:break-words site:hyphens-auto site:min-[53.75rem]:text-[min(2.875rem,3.5vw)]">
                    {post.title}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
        <div className="site:grid site:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">
          <a href={articles.indexHref} data-format-tone={tones.rows[3]} className={BLOCK}>
            {siteCopy(snapshot.locale).allPosts}
          </a>
          {link && (
            <a
              href={link.href}
              data-field={link.field}
              data-format-tone={tones.link}
              className={BLOCK}
            >
              <span className="site:min-w-0">{link.label}</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

/** Legal links, sharing and the channels in one line; the columns decide where it sits. */
function Foot({
  snapshot,
  links,
  url,
  className = '',
}: {
  snapshot: PublishedSiteSnapshot;
  links: SiteLinks;
  url: string;
  className?: string;
}) {
  return (
    <div
      className={`site:flex site:flex-wrap site:items-center site:justify-between site:pe-2 site:pb-1 site:min-[53.75rem]:px-6 site:min-[53.75rem]:pb-4 ${className}`}
    >
      <FormatFooter snapshot={snapshot} links={links} />
      <div className="site:ms-auto site:flex site:flex-wrap site:items-center site:justify-end site:ps-3">
        <ShareButton snapshot={snapshot} url={url} />
        <ChannelIcons snapshot={snapshot} className="site:justify-end" />
      </div>
    </div>
  );
}

export function LinksPlakat({ snapshot, links, data }: FormatDesignProps<'links'>) {
  const tones = TONES[snapshot.variant];
  const lines = nameLines(snapshot.site_title);
  const tagline = snapshot.tagline.trim();
  const rows = linkRows(snapshot);
  const split = rows.length > 0;
  const frame = {
    snapshot,
    links,
    design: 'links-plakat',
    tone: tones.page,
    footer: null,
  } as const;

  if (data.articles && data.articles.posts.length > 0) {
    return (
      <FormatPage {...frame}>
        <div className="site:flex site:grow site:flex-col site:min-[53.75rem]:grid site:min-[53.75rem]:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] site:min-[53.75rem]:grid-rows-[auto_1fr_auto]">
          <header className="site:px-5 site:pt-7 site:pb-5.5 site:min-[53.75rem]:col-span-2 site:min-[53.75rem]:px-12 site:min-[53.75rem]:pt-8 site:min-[53.75rem]:pb-7">
            <h1
              data-field="site_title"
              className="site:text-[clamp(2.25rem,16vw,3.875rem)] site:leading-[0.9] site:tracking-[-0.01em] site:break-words site:text-accent site:hyphens-auto site:min-[53.75rem]:text-[5.25rem]"
            >
              {lines.join(' ')}
            </h1>
          </header>
          <Articles
            snapshot={snapshot}
            articles={data.articles}
            link={formatLinks(snapshot)[0]}
            tones={tones}
          />
          <Foot
            snapshot={snapshot}
            links={links}
            url={data.canonicalUrl}
            className="site:min-[53.75rem]:col-span-2"
          />
        </div>
      </FormatPage>
    );
  }

  return (
    <FormatPage {...frame}>
      <div
        className={`site:flex site:grow site:flex-col ${split ? 'site:min-[53.75rem]:grid site:min-[53.75rem]:grid-cols-2 site:min-[53.75rem]:grid-rows-[1fr_auto]' : ''}`}
      >
        <header
          className={`site:px-5 site:pt-10 site:pb-7 site:min-[53.75rem]:px-12 site:min-[53.75rem]:pt-16 site:min-[53.75rem]:pb-8 ${split ? '' : 'site:grow'}`}
        >
          <h1
            data-field="site_title"
            className={`site:leading-[0.86] site:tracking-[-0.01em] site:break-words site:text-accent ${nameSize(lines)}`}
          >
            {lines.map((line, i) => (
              <span key={line + i} className="site:block">
                {i > 0 ? ' ' : ''}
                {line}
              </span>
            ))}
          </h1>
          {tagline !== '' && (
            <p
              data-field="tagline"
              className="site:mt-6 site:text-[1.1875rem] site:leading-[1.4] site:break-words"
            >
              {tagline}
            </p>
          )}
        </header>
        {split && (
          <ul
            data-links=""
            className="site:flex site:grow site:flex-col site:min-[53.75rem]:col-start-2 site:min-[53.75rem]:row-span-2 site:min-[53.75rem]:row-start-1"
          >
            {rows.map((row, i) => (
              <li key={row.id} className="site:flex site:flex-auto site:flex-col">
                <Row snapshot={snapshot} row={row} tone={tones.rows[i % tones.rows.length]!} />
              </li>
            ))}
          </ul>
        )}
        <Foot snapshot={snapshot} links={links} url={data.canonicalUrl} />
      </div>
    </FormatPage>
  );
}
