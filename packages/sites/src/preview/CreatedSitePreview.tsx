import { buildSitePreviewSnapshot, type SupportedLocale } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { cn } from '@gruenerator/shared/utils';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { siteHandleKey, toApiError, type SiteByHandleData } from '../hooks/useSite';

import { ScaledSitePreview } from './ScaledSitePreview';

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 760 };

/**
 * The stored page of a site, for a card outside the editor (the chat). Draws nothing while it
 * loads, without access, or once the site is gone. Needs no `SitesProvider`.
 */
export function CreatedSitePreview({
  handle,
  locale,
}: {
  handle: string;
  /** The reader's; the site's own locale wins. */
  locale: SupportedLocale;
}) {
  // Same key and shape as `useSiteByHandle`, so the editor and this card share one answer.
  const { data } = useQuery<SiteByHandleData | null>({
    queryKey: siteHandleKey(handle),
    queryFn: async () => {
      const res = await getContractsClient().sites.getSiteByHandle({ params: { handle } });
      if (res.status === 404) return null;
      if (res.status !== 200) throw toApiError(res);
      return res.body;
    },
    retry: false,
  });
  const snapshot = useMemo(
    () => (data ? buildSitePreviewSnapshot(data.site, data.locale ?? locale) : null),
    [data, locale]
  );
  if (!snapshot) return null;

  const isForm = !!snapshot.sections.format;
  return (
    <div
      className={cn(
        'w-full overflow-hidden rounded-xl ring-1 ring-black/10 dark:ring-white/15',
        isForm ? 'max-w-[13rem]' : 'max-w-[28rem]'
      )}
    >
      <ScaledSitePreview
        snapshot={snapshot}
        aspectClassName={cn(isForm ? 'aspect-[390/844]' : 'aspect-[1280/760]', 'rounded-none')}
        viewport={isForm ? PHONE : DESKTOP}
      />
    </div>
  );
}
