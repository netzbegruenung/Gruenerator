import { pageLinkTarget, type PublishedSiteSnapshot, type SitePage } from '@gruenerator/contracts';

import { safeHref } from './links.js';
import { type SiteLinks } from './paths.js';

type SnapshotPage = PublishedSiteSnapshot['sections']['pages'][number];

/** The page with this id, or the home page: an unknown id never leaves a site without a page. */
export function sitePageOf(snapshot: PublishedSiteSnapshot, pageId?: string): SnapshotPage {
  const pages = snapshot.sections.pages;
  return (pageId === undefined ? undefined : pages.find((page) => page.id === pageId)) ?? pages[0]!;
}

export function isHomePage(snapshot: PublishedSiteSnapshot, page: Pick<SitePage, 'id'>): boolean {
  return snapshot.sections.pages[0]?.id === page.id;
}

/** The pages after the home page that show in navigation and footer (never a hidden one). */
export function furtherPages(snapshot: PublishedSiteSnapshot): SnapshotPage[] {
  return snapshot.sections.pages.slice(1).filter((page) => !page.hidden);
}

export interface ResolvedLink {
  href: string;
  /** Set for a link to a page of the site; the editor intercepts clicks on it. */
  pageId: string | null;
}

/** The href a link field renders as, or null when it is unusable (also a `page:` link to nowhere). */
export function resolveLink(
  raw: string,
  snapshot: PublishedSiteSnapshot,
  links: Pick<SiteLinks, 'home' | 'page'> | null
): ResolvedLink | null {
  const target = pageLinkTarget(raw.trim());
  if (target === null) {
    const href = safeHref(raw);
    return href === null ? null : { href, pageId: null };
  }
  if (links === null) return null;
  const pages = snapshot.sections.pages;
  const index = pages.findIndex((page) => page.id === target);
  const page = pages[index];
  if (!page) return null;
  return { href: index === 0 ? links.home : links.page(page.slug), pageId: page.id };
}
