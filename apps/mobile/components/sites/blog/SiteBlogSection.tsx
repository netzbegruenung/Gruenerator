import { type SiteListItem, type SitePostListItem } from '@gruenerator/contracts';
import { useRouter } from 'expo-router';

import { useCreateSitePost, useSitePosts } from '../../../hooks/useSiteBlog';
import { useNoticeStore } from '../../../stores/noticeStore';
import { DetailSection, Hint } from '../../agentura/detail/DetailParts';
import { ListGroup, ListRow } from '../../common/ListRow';

import { articleStatusLabel, articleTitle, blogEditorPath } from './siteBlog';

/** How many articles the website screen shows before „Alle Artikel“. */
const NEWEST = 3;

type Router = ReturnType<typeof useRouter>;

export function openBlogEditor(router: Router, site: SiteListItem, postId?: string) {
  router.push({
    pathname: '/(fullscreen)/web-viewer',
    params: { path: blogEditorPath(site.subdomain, postId), title: site.site_title },
  });
}

export function openArticle(router: Router, site: SiteListItem, post: SitePostListItem) {
  router.push({
    pathname: '/(focused)/sites/artikel/[postId]',
    params: { postId: post.id, site: site.id },
  });
}

/** „Neuer Artikel“: an empty draft, then straight into the editor. Viewers cannot write. */
export function useNewArticle(site: SiteListItem) {
  const router = useRouter();
  const create = useCreateSitePost(site.id);
  const start = () =>
    create.mutate(undefined, {
      onSuccess: (post) => openBlogEditor(router, site, post.id),
      onError: (e) => useNoticeStore.getState().show('error', e.message),
    });
  return { start, pending: create.isPending, allowed: site.role !== 'viewer' };
}

export function ArticleRows({
  site,
  posts,
  trailing = false,
}: {
  site: SiteListItem;
  posts: readonly SitePostListItem[];
  /** Whether another row follows in the same group. */
  trailing?: boolean;
}) {
  const router = useRouter();
  return posts.map((post, i) => (
    <ListRow
      key={post.id}
      icon={post.status === 'published' ? 'document-text' : 'document-text-outline'}
      title={articleTitle(post)}
      value={articleStatusLabel(post)}
      last={!trailing && i === posts.length - 1}
      onPress={() => openArticle(router, site, post)}
    />
  ));
}

/** The blog on a website's screen: the newest articles, all of them, and a new one. */
export function SiteBlogSection({ site }: { site: SiteListItem }) {
  const router = useRouter();
  const posts = useSitePosts(site.id);
  const newArticle = useNewArticle(site);
  const all = posts.data?.posts ?? [];
  const shown = all.slice(0, NEWEST);

  return (
    <DetailSection title="Blog">
      <ListGroup>
        <ArticleRows
          site={site}
          posts={shown}
          trailing={all.length > NEWEST || newArticle.allowed}
        />
        {all.length > NEWEST ? (
          <ListRow
            icon="albums-outline"
            title="Alle Artikel"
            value={String(all.length)}
            onPress={() =>
              router.push({ pathname: '/(focused)/sites/blog/[id]', params: { id: site.id } })
            }
          />
        ) : null}
        {newArticle.allowed ? (
          <ListRow
            icon="add-circle-outline"
            title="Neuer Artikel"
            accessoryType="none"
            disabled={newArticle.pending}
            last
            onPress={newArticle.start}
          />
        ) : null}
      </ListGroup>
      {posts.isError ? <Hint tone="error">Die Artikel konnten nicht geladen werden.</Hint> : null}
      {posts.data && all.length === 0 ? (
        <Hint>
          Noch keine Artikel. Ein Artikel ist online, sobald er und die Website veröffentlicht sind.
        </Hint>
      ) : null}
    </DetailSection>
  );
}
