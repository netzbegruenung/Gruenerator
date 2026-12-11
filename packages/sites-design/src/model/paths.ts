export interface SiteLinks {
  home: string;
  impressum: string;
  datenschutz: string;
  report: string | null;
}

/** `atRoot`: the Website owns the whole host (an own domain), so its pages sit at `/`. */
export function sitePaths(
  handle: string,
  atRoot = false
): Pick<SiteLinks, 'home' | 'impressum' | 'datenschutz'> {
  if (atRoot) return { home: '/', impressum: '/impressum', datenschutz: '/datenschutz' };
  const base = `/${encodeURIComponent(handle)}`;
  return { home: base, impressum: `${base}/impressum`, datenschutz: `${base}/datenschutz` };
}
