/** @jsxRuntime automatic @jsxImportSource react */
import { type PublishedSiteSnapshot } from '@gruenerator/contracts';

import { formatPostDate, readingMinutes, type SiteArticle } from '../../model/blog.js';
import { siteCopy } from '../../model/copy.js';
import { type SiteLinks } from '../../model/paths.js';
import { CONTAINER } from '../layout.js';
import { SiteShell } from '../SiteBody.js';
import { SiteImage } from '../SiteImage.js';
import { SiteRichText } from '../SiteRichText.js';

/** The text column of an article: narrower than the page, as on gruene.de articles. */
const COLUMN = 'site:mx-auto site:w-full site:max-w-[47.5rem]';
const BACK_LINK =
  'site:inline-flex site:min-h-11 site:items-center site:self-start site:font-[700] site:text-link site:underline-offset-4 site:hover:underline';

export function SiteArticleBody({
  snapshot,
  links,
  article,
}: {
  snapshot: PublishedSiteSnapshot;
  links: SiteLinks;
  article: SiteArticle;
}) {
  const copy = siteCopy(snapshot.locale);
  const blog = links.blog!;
  const { post, older, newer } = article;
  const category = post.categories[0] ?? null;
  const byline = [
    post.authorName.trim(),
    formatPostDate(post.publishedAt, snapshot.locale),
    copy.readingTime(readingMinutes(post)),
  ].filter((part) => part !== '');

  return (
    <SiteShell snapshot={snapshot} links={links} visible={[]} backHome={null} inBlog>
      <article data-ground="paper" className="site:pt-12 site:pb-section">
        <header className={CONTAINER}>
          <div className={`${COLUMN} site:flex site:flex-col site:gap-4`}>
            <a href={blog.index} className={BACK_LINK}>
              {`← ${copy.allPosts}`}
            </a>
            {category && (
              <a
                href={blog.term('category', category.slug)}
                className="site:self-start site:text-[0.8125rem] site:font-[800] site:uppercase site:tracking-[0.06em] site:text-accent site:underline-offset-4 site:hover:underline"
              >
                {category.name}
              </a>
            )}
            <h1 className="site:text-h2 site:text-heading site:hyphens-manual site:break-words">
              {post.title}
            </h1>
            {post.excerpt.trim() !== '' && <p className="site:text-lead">{post.excerpt}</p>}
            <p className="site:text-small site:font-[600]">{byline.join(' · ')}</p>
          </div>
        </header>
        {post.coverImage !== '' && (
          <div className={`${CONTAINER} site:my-10`}>
            <SiteImage
              url={post.coverImage}
              slot="cover"
              focus={post.coverImageFocus}
              className="site:mx-auto site:aspect-[16/7] site:max-w-[65rem] site:rounded-card"
            />
          </div>
        )}
        <div className={`${CONTAINER} ${post.coverImage === '' ? 'site:mt-10' : ''}`}>
          <div className={COLUMN}>
            <SiteRichText
              content={post.body}
              className="site:text-[1.1875rem] site:leading-[1.7] site:hyphens-auto"
            />
            {post.tags.length > 0 && (
              <div className="site:mt-10 site:flex site:flex-wrap site:items-center site:gap-2 site:border-t site:border-ink/15 site:pt-6">
                <h2 className="site:me-1 site:text-small site:font-[700]">{`${copy.tags}:`}</h2>
                <ul className="site:flex site:flex-wrap site:gap-2">
                  {post.tags.map((tag) => (
                    <li key={tag.slug}>
                      <a
                        href={blog.term('tag', tag.slug)}
                        data-ground="surface"
                        className="site:inline-flex site:min-h-9 site:items-center site:rounded-pill site:px-3 site:text-small site:font-[600] site:no-underline site:hover:underline"
                      >
                        {`#${tag.name}`}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {(older || newer) && (
              <nav aria-label={copy.morePosts} className="site:mt-8">
                <ul className="site:grid site:gap-4 site:sm:grid-cols-2">
                  {[
                    { post: older, label: `← ${copy.olderPost}`, end: false },
                    { post: newer, label: `${copy.newerPost} →`, end: true },
                  ].map(({ post: other, label, end }) =>
                    other ? (
                      <li key={label} className={end ? 'site:sm:col-start-2' : ''}>
                        <a
                          href={blog.post(other.slug)}
                          className={`site:flex site:h-full site:flex-col site:gap-1 site:rounded-card site:border site:border-ink/15 site:p-5 site:no-underline site:hover:underline ${end ? 'site:sm:text-end' : ''}`}
                        >
                          <span className="site:text-small site:font-[700]">{label}</span>
                          <span className="site:font-[800] site:text-heading">{other.title}</span>
                        </a>
                      </li>
                    ) : null
                  )}
                </ul>
              </nav>
            )}
          </div>
        </div>
      </article>
    </SiteShell>
  );
}
