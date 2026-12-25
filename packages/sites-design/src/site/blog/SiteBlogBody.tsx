/** @jsxRuntime automatic @jsxImportSource react */
import { type PublishedSiteSnapshot } from '@gruenerator/contracts';

import { type SiteBlogIndex } from '../../model/blog.js';
import { siteCopy } from '../../model/copy.js';
import { type SiteBlogLinks, type SiteLinks } from '../../model/paths.js';
import { CONTAINER } from '../layout.js';
import { SiteShell } from '../SiteBody.js';

import { PostCard } from './PostCard.js';

const KICKER =
  'site:text-[0.8125rem] site:font-[800] site:uppercase site:tracking-[0.06em] site:text-accent';
const PAGE_LINK =
  'site:inline-flex site:min-h-11 site:min-w-11 site:items-center site:justify-center site:rounded-pill site:border site:px-4 site:font-[700] site:no-underline site:hover:underline site:underline-offset-4';

function RssIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M5 11a8 8 0 0 1 8 8M5 5a14 14 0 0 1 14 14" />
      <circle cx="6" cy="18" r="1.5" fill="currentColor" />
    </svg>
  );
}

function Pagination({
  index,
  blog,
  label,
  newer,
  older,
}: {
  index: SiteBlogIndex;
  blog: SiteBlogLinks;
  label: string;
  newer: string;
  older: string;
}) {
  if (index.pageCount <= 1) return null;
  const href = (n: number) =>
    index.term
      ? `${blog.term(index.term.kind, index.term.slug)}${n > 1 ? `?seite=${n}` : ''}`
      : blog.indexPage(n);
  const pages = Array.from({ length: index.pageCount }, (_, i) => i + 1);
  return (
    <nav aria-label={label}>
      <ul className="site:flex site:flex-wrap site:justify-center site:gap-2">
        {index.page > 1 && (
          <li>
            <a href={href(index.page - 1)} className={PAGE_LINK}>
              {`← ${newer}`}
            </a>
          </li>
        )}
        {pages.map((n) => (
          <li key={n}>
            <a
              href={href(n)}
              {...(n === index.page ? { 'aria-current': 'page' as const } : {})}
              className={`${PAGE_LINK} ${n === index.page ? 'site:border-2 site:border-current site:text-heading' : ''}`}
            >
              {n}
            </a>
          </li>
        ))}
        {index.page < index.pageCount && (
          <li>
            <a href={href(index.page + 1)} className={PAGE_LINK}>
              {`${older} →`}
            </a>
          </li>
        )}
      </ul>
    </nav>
  );
}

/** The blog's overview, or the archive of one category or tag, page by page. */
export function SiteBlogBody({
  snapshot,
  links,
  index,
}: {
  snapshot: PublishedSiteSnapshot;
  links: SiteLinks;
  index: SiteBlogIndex;
}) {
  const copy = siteCopy(snapshot.locale);
  const blog = links.blog!;
  // The newest article leads the first page of the overview; an archive is a plain grid.
  const lead = index.term === null && index.page === 1 ? (index.posts[0] ?? null) : null;
  const rest = lead ? index.posts.slice(1) : index.posts;

  return (
    <SiteShell snapshot={snapshot} links={links} visible={[]} backHome={null} inBlog>
      <div data-ground="surface" className="site:py-hero">
        <div className={`${CONTAINER} site:flex site:flex-col site:gap-3`}>
          {index.term && (
            <p className={KICKER}>{index.term.kind === 'category' ? copy.category : copy.tag}</p>
          )}
          <h1 className="site:text-h2 site:text-heading site:hyphens-manual site:break-words">
            {index.term ? index.term.name : copy.blog}
          </h1>
          {index.pageCount > 1 && (
            <p className="site:text-small">{copy.pageOf(index.page, index.pageCount)}</p>
          )}
          <a
            href={blog.feed}
            className="site:inline-flex site:min-h-11 site:items-center site:gap-2 site:self-start site:font-[700] site:text-link site:underline-offset-4 site:hover:underline"
          >
            <RssIcon />
            {copy.rssFeed}
          </a>
        </div>
      </div>
      <div data-ground="paper" className="site:py-section">
        <div className={`${CONTAINER} site:flex site:flex-col site:gap-12`}>
          {lead && (
            <PostCard
              post={lead}
              href={blog.post(lead.slug)}
              layout="lead"
              heading="h2"
              locale={snapshot.locale}
              readMore={copy.readMore}
            />
          )}
          {rest.length > 0 && (
            <ul className="site:grid site:gap-x-8 site:gap-y-12 site:sm:grid-cols-2 site:lg:grid-cols-3">
              {rest.map((post) => (
                <li key={post.slug}>
                  <PostCard
                    post={post}
                    href={blog.post(post.slug)}
                    layout="grid"
                    heading="h2"
                    locale={snapshot.locale}
                  />
                </li>
              ))}
            </ul>
          )}
          <Pagination
            index={index}
            blog={blog}
            label={copy.blogNav}
            newer={copy.newerPosts}
            older={copy.olderPosts}
          />
        </div>
      </div>
    </SiteShell>
  );
}
