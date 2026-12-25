import {
  type PublishedSiteSnapshot,
  type SiteLanguage,
  type SiteVariant,
  type SupportedLocale,
} from '@gruenerator/contracts';

/** `language` is what the page is written in; the locale stays the country, with its design. */
export function siteRootAttributes(
  snapshot: PublishedSiteSnapshot,
  language: SiteLanguage | null = null
): {
  lang: SupportedLocale | SiteLanguage;
  dir?: 'rtl';
  'data-site-locale': SupportedLocale;
  'data-site-variant': SiteVariant;
} {
  return {
    lang: language ?? snapshot.locale,
    ...(language === 'ar' ? { dir: 'rtl' as const } : {}),
    'data-site-locale': snapshot.locale,
    'data-site-variant': snapshot.variant,
  };
}
