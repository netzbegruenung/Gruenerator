import { type SiteListItem, type SitePostListItem } from '@gruenerator/contracts';
import { useRouter } from 'expo-router';

import { useCreateSitePost } from '../../../hooks/useSiteBlog';
import { useNoticeStore } from '../../../stores/noticeStore';

import { articleRoute, blogEditorPath } from './siteBlog';

type Router = ReturnType<typeof useRouter>;

/** The web editor of the blog or of one article, for what the app does not edit itself. */
export function openBlogEditor(router: Router, site: SiteListItem, postId?: string) {
  router.push({
    pathname: '/(fullscreen)/web-viewer',
    params: { path: blogEditorPath(site.subdomain, postId), title: site.site_title },
  });
}

export function openArticle(
  router: Router,
  site: SiteListItem,
  post: Pick<SitePostListItem, 'id' | 'documentId'>,
  fresh = false
) {
  router.push(articleRoute(site, post, fresh));
}

/** „Neuer Artikel“: an empty draft, then straight into the editor. Viewers cannot write. */
export function useNewArticle(site: SiteListItem) {
  const router = useRouter();
  const create = useCreateSitePost(site.id);
  const start = () =>
    create.mutate(undefined, {
      onSuccess: (post) => openArticle(router, site, post, true),
      onError: (e) => useNoticeStore.getState().show('error', e.message),
    });
  return { start, pending: create.isPending, allowed: site.role !== 'viewer' };
}
