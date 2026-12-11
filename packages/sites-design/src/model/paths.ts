export interface SiteLinks {
  home: string;
  impressum: string;
  datenschutz: string;
  /** Path of a further page by its slug. */
  page: (slug: string) => string;
  report: string | null;
}

export function sitePaths(handle: string): Omit<SiteLinks, 'report'> {
  const base = `/${encodeURIComponent(handle)}`;
  return {
    home: base,
    impressum: `${base}/impressum`,
    datenschutz: `${base}/datenschutz`,
    page: (slug) => `${base}/${encodeURIComponent(slug)}`,
  };
}
