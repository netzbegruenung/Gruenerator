/** @jsxRuntime automatic @jsxImportSource react */
import { type PublishedSiteSnapshot, SITE_EASY_LANGUAGE } from '@gruenerator/contracts';

import { siteCopy } from '../model/copy.js';
import { sectionGround } from '../model/grounds.js';
import { furtherPages } from '../model/pages.js';
import { pageLanguage, type SiteLinks } from '../model/paths.js';

import { CONTAINER } from './layout.js';

const LEGAL_LINK =
  'site:inline-flex site:min-h-11 site:items-center site:text-link site:underline site:underline-offset-4 site:hover:decoration-2';

export function SiteFooter({
  snapshot,
  links,
}: {
  snapshot: PublishedSiteSnapshot;
  links: SiteLinks;
}) {
  const copy = siteCopy(snapshot.locale, pageLanguage(links));
  const name = snapshot.site_title.trim();
  const pages = furtherPages(snapshot);
  const easy =
    links.languages?.current.code === SITE_EASY_LANGUAGE
      ? null
      : links.languages?.entries.find((entry) => entry.code === SITE_EASY_LANGUAGE);
  const items: { href: string; label: string; pageId?: string; german?: boolean }[] = [
    ...pages.map((page) => ({
      href: links.page(page.slug),
      label: page.title,
      pageId: page.id,
    })),
    ...(links.blog ? [{ href: links.blog.index, label: copy.blog }] : []),
    ...(easy ? [{ href: easy.href, label: easy.name, german: true }] : []),
    { href: links.impressum, label: copy.impressum },
    { href: links.datenschutz, label: copy.datenschutz },
    ...(links.report !== null ? [{ href: links.report, label: copy.report }] : []),
  ];

  return (
    <footer data-ground={sectionGround(snapshot.variant, 'footer', snapshot.locale)}>
      <div
        className={`${CONTAINER} site:flex site:flex-col site:gap-6 site:py-12 site:md:flex-row site:md:flex-wrap site:md:items-center site:md:justify-between`}
      >
        <p className="site:min-w-0 site:font-[700] site:wrap-anywhere">
          {name !== '' && `${name} · `}
          <bdi lang="de">{copy.partyName}</bdi>
        </p>
        <nav
          aria-label={
            pages.length > 0 || links.blog || easy ? copy.footerNavWithPages : copy.legalNav
          }
        >
          <ul className="site:flex site:flex-wrap site:gap-x-6">
            {items.map((item) => (
              <li key={item.pageId ?? item.label}>
                <a
                  href={item.href}
                  {...(item.pageId ? { 'data-site-page': item.pageId } : {})}
                  {...(item.german ? { lang: 'de', hrefLang: 'de' } : {})}
                  className={LEGAL_LINK}
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <p className="site:text-small site:md:basis-full">{copy.poweredBy}</p>
      </div>
    </footer>
  );
}
