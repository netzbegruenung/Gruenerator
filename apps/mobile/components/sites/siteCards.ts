import { SITE_STATUS_LABEL, siteStatus, type SiteListItem } from '@gruenerator/contracts';

import { type RecentItem } from '../../hooks/useRecentActivity';

/** The web editor of one site, opened in the web viewer. */
export function siteEditorPath(subdomain: string): string {
  return `/sites/${encodeURIComponent(subdomain)}`;
}

/** The public address, only while the site is published and not hidden. */
export function siteLiveUrl(site: SiteListItem, publicOrigin: string | null): string | null {
  if (!publicOrigin || siteStatus(site) !== 'published') return null;
  return `${publicOrigin.replace(/\/$/, '')}/${site.subdomain}`;
}

/** A site as a Studio-style card: portrait as thumbnail, status (and project) before the date. */
export function toSiteCard(site: SiteListItem): RecentItem {
  const status = SITE_STATUS_LABEL[siteStatus(site)];
  return {
    id: site.id,
    title: site.site_title,
    date: site.updated_at ?? '',
    type: 'site',
    href: siteEditorPath(site.subdomain),
    ...(site.profile_image ? { thumbnailUrl: site.profile_image } : {}),
    kindLabel: site.group ? `${status} · ${site.group.name}` : status,
  };
}
