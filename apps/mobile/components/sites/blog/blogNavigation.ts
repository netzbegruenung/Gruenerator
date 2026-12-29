import { type SiteListItem, type SitePostListItem } from '@gruenerator/contracts';
import { useRouter } from 'expo-router';

import { useCreateSitePost } from '../../../hooks/useSiteBlog';
import { useNoticeStore } from '../../../stores/noticeStore';

import { articleRoute } from './siteBlog';

type Router = ReturnType<typeof useRouter>;

export function openArticle(
  router: Router,
  site: SiteListItem,
  post: Pick<SitePostListItem, 'documentId'>
) {
  router.push(articleRoute(site, post));
}

/** „Neuer Artikel“: an empty draft, then straight into its document. Viewers cannot write. */
export function useNewArticle(site: SiteListItem) {
  const router = useRouter();
  const create = useCreateSitePost(site.id);
  const start = () =>
    create.mutate(undefined, {
      onSuccess: (post) => openArticle(router, site, post),
      onError: (e) => useNoticeStore.getState().show('error', e.message),
    });
  return { start, pending: create.isPending, allowed: site.role !== 'viewer' };
}
