import {
  buildSitePreviewSnapshot,
  type SitePost,
  type SupportedLocale,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { siteHandleKey, toApiError, type SiteByHandleData } from '../hooks/useSite';
import { SitePreviewFrame } from '../preview/SitePreviewFrame';

import { useSitePostPreview } from './blogApi';

/**
 * The article as its public page will show it, from the server's conversion of the live
 * document. Needs no `SitesProvider`.
 */
export function ArticlePreview({
  post,
  handle,
  locale = 'de-DE',
}: {
  post: SitePost;
  handle: string;
  /** The reader's; the site's own locale wins. */
  locale?: SupportedLocale;
}) {
  const site = useQuery<SiteByHandleData | null>({
    queryKey: siteHandleKey(handle),
    queryFn: async () => {
      const res = await getContractsClient().sites.getSiteByHandle({ params: { handle } });
      if (res.status === 404) return null;
      if (res.status !== 200) throw toApiError(res);
      return res.body;
    },
    retry: false,
  });
  const preview = useSitePostPreview(post.siteId, post.id);
  const snapshot = useMemo(
    () => (site.data ? buildSitePreviewSnapshot(site.data.site, site.data.locale ?? locale) : null),
    [site.data, locale]
  );
  const article = useMemo(() => {
    if (!preview.data) return null;
    return {
      post: {
        ...preview.data.post,
        slug: post.slug || 'vorschau',
        publishedAt: post.publishedAt ?? new Date().toISOString(),
        updatedAt: post.updatedAt,
        categories: post.categories,
        tags: post.tags,
      },
      older: null,
      newer: null,
    };
  }, [preview.data, post]);

  // A failed read keeps the old data around; an older text must not pass for the current one.
  if (preview.isError || !snapshot || !article) {
    const failed = preview.isError || site.isError || site.data === null;
    return (
      <p role="status" className="p-lg text-center text-sm text-foreground">
        {failed ? 'Die Vorschau ist gerade nicht erreichbar.' : 'Vorschau wird geladen …'}
      </p>
    );
  }
  return (
    <SitePreviewFrame
      snapshot={snapshot}
      handle={handle}
      title="Vorschau des Artikels"
      className="h-full w-full border-0"
      article={article}
      mode="public"
    />
  );
}
