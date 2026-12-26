/** @jsxRuntime automatic @jsxImportSource react */
import { selectBlockPosts } from '../../model/blog.js';
import {
  blockField,
  CONTAINER,
  editableText,
  type Placement,
  Section,
  type SectionContext,
  SectionHeading,
} from '../layout.js';
import { PostCard } from '../blog/PostCard.js';
import { Placeholder } from '../Placeholder.js';

/**
 * „Neueste Artikel“: the newest blog articles as cards, three in a row on the block's ground, or
 * two rows with a small picture. A public page without matching articles leaves the block out
 * (`renderSitePage`); the editor canvas folds it to a row until one is live.
 */
const ALL_POSTS =
  'site:inline-flex site:min-h-11 site:items-center site:font-[800] site:text-link site:underline-offset-4 site:hover:underline';

export function PostsSection({ ctx, place }: { ctx: SectionContext; place: Placement<'posts'> }) {
  const { copy } = ctx;
  const { anchor, ground, block } = place;
  const titleField = blockField(block, 'title');
  const title = block.title.trim() || copy.postsDefault;
  const linkField = blockField(block, 'linkLabel');
  const linkLabel = block.linkLabel?.trim() || copy.allPosts;
  const posts = selectBlockPosts(block, ctx.blog?.posts ?? []);
  const links = ctx.blog?.links ?? null;
  const twoColumns = block.columns === 2;

  return (
    <Section
      ctx={ctx}
      place={place}
      className="site:py-section"
      empty={posts.length === 0 || !links}
    >
      <div className={`${CONTAINER} site:flex site:flex-col site:gap-8`}>
        <div className="site:flex site:flex-wrap site:items-end site:justify-between site:gap-x-6 site:gap-y-3">
          <div>
            <SectionHeading id={`${anchor}-titel`} field={titleField} bar={block.headingBar}>
              {editableText(ctx, titleField, copy.postsDefault, title)}
            </SectionHeading>
          </div>
          {links &&
            posts.length > 0 &&
            (ctx.edit ? (
              // While editing, no link: a click places the cursor in the label.
              <span data-field={linkField} className={ALL_POSTS}>
                {ctx.edit.text(linkField, copy.allPosts)}
                {` ${copy.arrow}`}
              </span>
            ) : (
              <a href={links.index} className={ALL_POSTS}>
                {`${linkLabel} ${copy.arrow}`}
              </a>
            ))}
        </div>
        {posts.length === 0 || !links ? (
          <Placeholder field={`blocks.${block.id}`} text={copy.emptyPosts} mode={ctx.mode} />
        ) : (
          <ul
            // Articles are never translated: on a translated page they stay marked as German.
            {...(ctx.language ? { lang: 'de', dir: 'ltr' } : {})}
            className={`site:grid site:gap-7 ${twoColumns ? 'site:md:grid-cols-2' : 'site:sm:grid-cols-2 site:lg:grid-cols-3'}`}
          >
            {posts.map((post) => (
              <li key={post.slug}>
                <PostCard
                  post={post}
                  href={links.post(post.slug)}
                  layout={twoColumns ? 'row' : 'card'}
                  heading="h3"
                  locale={ctx.snapshot.locale}
                  {...(twoColumns ? {} : { ground: ground === 'paper' ? 'surface' : 'paper' })}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}
