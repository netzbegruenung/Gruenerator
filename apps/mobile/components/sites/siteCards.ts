import { siteStatus, type SiteListItem } from '@gruenerator/contracts';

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

/** `https://grsites.de` + `anna` → `grsites.de/anna`; the bare handle without an origin. */
export function siteAddressLabel(publicOrigin: string | null, subdomain: string): string {
  const host = publicOrigin ? publicOrigin.replace(/^https?:\/\//, '').replace(/\/$/, '') : null;
  return host ? `${host}/${subdomain}` : subdomain;
}

/**
 * A site as a Studio-style card: address (and project) before the date, so two sites of the same
 * name can be told apart. The status sits on the thumbnail (`SiteStatusPill`).
 */
export function toSiteCard(site: SiteListItem, publicOrigin: string | null): RecentItem {
  const address = siteAddressLabel(publicOrigin, site.subdomain);
  return {
    id: site.id,
    title: site.site_title,
    date: site.updated_at ?? '',
    type: 'site',
    href: siteEditorPath(site.subdomain),
    kindLabel: site.group ? `${site.group.name} · ${address}` : address,
  };
}
