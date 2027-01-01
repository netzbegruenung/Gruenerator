import {
  SITE_EASY_LANGUAGE,
  type SiteLanguage,
  siteLanguage,
  type SiteTermKind,
  type SiteVersionLanguage,
  type SupportedLocale,
} from '@gruenerator/contracts';

/** Paths of the blog under a Website; absent from `SiteLinks` while no article is online. */
export interface SiteBlogLinks {
  index: string;
  /** Page `n` of the overview (1 is the overview itself). */
  indexPage: (n: number) => string;
  post: (slug: string) => string;
  term: (kind: SiteTermKind, slug: string) => string;
  feed: string;
}

/** One entry of the language menu; the German original is `de`. */
export interface SiteLanguageEntry {
  code: 'de' | SiteVersionLanguage;
  /** Leichte Sprache is German and has no flag. */
  flag: string | null;
  name: string;
  href: string;
}

export interface SiteLanguageMenu {
  current: SiteLanguageEntry;
  entries: readonly SiteLanguageEntry[];
  /** A translated page says above its footer that an AI translated it. */
  notice: boolean;
}

export interface SiteLinks {
  /** The Website's language versions; absent: German only. */
  languages?: SiteLanguageMenu;
  home: string;
  impressum: string;
  datenschutz: string;
  /** Path of a further page by its slug. */
  page: (slug: string) => string;
  /** The blog, or null while the Website has no published article. */
  blog: SiteBlogLinks | null;
  report: string | null;
}

/** German and the translations: what the header offers. Leichte Sprache is linked in the footer. */
export function headerLanguages(links: SiteLinks): readonly SiteLanguageEntry[] {
  const entries = links.languages?.entries.filter((entry) => entry.code !== SITE_EASY_LANGUAGE);
  return entries && entries.length > 1 ? entries : [];
}

/** The language a page is translated into; null on German pages, Leichte Sprache included. */
export function pageLanguage(links: SiteLinks): SiteLanguage | null {
  const code = links.languages?.current.code;
  return !code || code === 'de' || code === SITE_EASY_LANGUAGE ? null : code;
}

export function siteLanguageMenu(
  locale: SupportedLocale,
  versions: readonly SiteVersionLanguage[],
  current: 'de' | SiteVersionLanguage,
  paths: { home: string; version: (language: SiteVersionLanguage) => string }
): Omit<SiteLanguageMenu, 'notice'> | null {
  if (versions.length === 0) return null;
  const german: SiteLanguageEntry = {
    code: 'de',
    flag: locale === 'de-AT' ? '🇦🇹' : '🇩🇪',
    name: 'Deutsch',
    href: paths.home,
  };
  const entries = [
    german,
    ...versions.map((code): SiteLanguageEntry => {
      const href = paths.version(code);
      if (code === SITE_EASY_LANGUAGE) return { code, flag: null, name: 'Leichte Sprache', href };
      const { flag, name } = siteLanguage(code);
      return { code, flag, name, href };
    }),
  ];
  return { current: entries.find((entry) => entry.code === current) ?? german, entries };
}

/** The archive word of a term kind in its path (`/blog/kategorie/<slug>`). */
export const TERM_PATH_SEGMENTS: Record<SiteTermKind, string> = {
  category: 'kategorie',
  tag: 'schlagwort',
};

const pageQuery = (n: number): string => (n > 1 ? `?seite=${n}` : '');

/** `atRoot`: the Website owns the whole host (an own domain), so its pages sit at `/`. */
export function sitePaths(
  handle: string,
  atRoot = false
): Omit<SiteLinks, 'report' | 'blog'> & {
  blogPaths: SiteBlogLinks;
  sitemap: string;
  /** The Chatbot's page, and where its questions are posted. */
  chat: string;
  /** The contact file of a business card. */
  vcard: string;
  /** The Website in another language. */
  version: (language: SiteVersionLanguage) => string;
} {
  const base = atRoot ? '' : `/${encodeURIComponent(handle)}`;
  const blog = `${base}/blog`;
  return {
    home: base || '/',
    impressum: `${base}/impressum`,
    datenschutz: `${base}/datenschutz`,
    page: (slug) => `${base}/${encodeURIComponent(slug)}`,
    sitemap: `${base}/sitemap.xml`,
    chat: `${base}/chat`,
    vcard: `${base}/kontakt.vcf`,
    version: (language) => `${base}/${language}`,
    blogPaths: {
      index: blog,
      indexPage: (n) => `${blog}${pageQuery(n)}`,
      post: (slug) => `${blog}/${encodeURIComponent(slug)}`,
      term: (kind, slug) => `${blog}/${TERM_PATH_SEGMENTS[kind]}/${encodeURIComponent(slug)}`,
      feed: `${blog}/feed.xml`,
    },
  };
}
