export interface SiteLinks {
  home: string;
  impressum: string;
  datenschutz: string;
  /** Path of a further page by its slug. */
  page: (slug: string) => string;
  report: string | null;
}

/** `atRoot`: the Website owns the whole host (an own domain), so its pages sit at `/`. */
export function sitePaths(handle: string, atRoot = false): Omit<SiteLinks, 'report'> {
  const base = atRoot ? '' : `/${encodeURIComponent(handle)}`;
  return {
    home: base || '/',
    impressum: `${base}/impressum`,
    datenschutz: `${base}/datenschutz`,
    page: (slug) => `${base}/${encodeURIComponent(slug)}`,
  };
}
