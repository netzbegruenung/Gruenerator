import { type SiteListItem } from '@gruenerator/contracts';
import { useRouter } from 'expo-router';

import { useCreateSitePost } from '../../../hooks/useSiteBlog';
import { useNoticeStore } from '../../../stores/noticeStore';

import { blogEditorPath } from './siteBlog';

type Router = ReturnType<typeof useRouter>;

/** The web editor of the blog or of one article, for what the app does not edit itself. */
export function openBlogEditor(router: Router, site: SiteListItem, postId?: string) {
  router.push({
    pathname: '/(fullscreen)/web-viewer',
    params: { path: blogEditorPath(site.subdomain, postId), title: site.site_title },
  });
}

/** An article in the app's own editor; `fresh` for one just created („Neuer Artikel“). */
export function openArticle(router: Router, site: SiteListItem, postId: string, fresh = false) {
  router.push({
    pathname: '/(focused)/sites/artikel/[postId]',
    params: fresh ? { postId, site: site.id, neu: '1' } : { postId, site: site.id },
  });
}

/** „Neuer Artikel“: an empty draft, then straight into the editor. Viewers cannot write. */
export function useNewArticle(site: SiteListItem) {
  const router = useRouter();
  const create = useCreateSitePost(site.id);
  const start = () =>
    create.mutate(undefined, {
      onSuccess: (post) => openArticle(router, site, post.id, true),
      onError: (e) => useNoticeStore.getState().show('error', e.message),
    });
  return { start, pending: create.isPending, allowed: site.role !== 'viewer' };
}
