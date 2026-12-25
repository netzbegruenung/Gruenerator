/** @jsxRuntime automatic @jsxImportSource react */
import {
  type PublishedSiteSnapshot,
  type SiteBlock,
  type SiteBlockType,
} from '@gruenerator/contracts';

import { siteCopy } from '../model/copy.js';
import { HEADER_GROUND } from '../model/grounds.js';
import { furtherPages, sitePageOf } from '../model/pages.js';
import { headerLanguages, pageLanguage, type SiteLinks } from '../model/paths.js';
import { SECTION_ANCHORS, type SiteRenderMode, visibleBlocks } from '../model/visibility.js';

import { CONTAINER } from './layout.js';
import { Sunflower } from './Sunflower.js';

const NAV_TARGETS = [
  ['about', 'navAbout'],
  ['themes', 'navThemes'],
  ['actions', 'navActions'],
  ['contact', 'navContact'],
] as const satisfies readonly (readonly [SiteBlockType, string])[];

const NAV_LINK =
  'site:inline-flex site:min-h-11 site:items-center site:px-3 site:text-[1.125rem] site:font-[700] site:text-heading site:underline-offset-4 site:hover:underline';
const NAV_CTA =
  'site:inline-flex site:min-h-11 site:items-center site:rounded-pill site:bg-action site:px-5 site:font-[700] site:text-action-ink site:underline-offset-4 site:hover:underline';

const SUNFLOWER_YELLOW = 'site:text-[#fff17a]';

/**
 * The header over the hero photo: edge to edge with the page's side gutter, a little air above
 * and below. Its height (`site:min-h-*`) is what the photo hero's top padding clears.
 */
const HEADER_OVER_PHOTO =
  'site:relative site:w-full site:min-h-20 site:px-gutter site:py-4 site:md:min-h-28 site:md:py-6';

const MENU_SUMMARY = `${NAV_LINK} site:cursor-pointer site:list-none site:[&::-webkit-details-marker]:hidden`;

/** The id the blog's entry carries in the navigation; never a page id (those are site ids). */
const BLOG_ENTRY = '#blog';

type NavEntry = { id: string; href: string; label: string; page: boolean };

/** The person's menu settings (`sections.nav`): absent keys keep today's menu. */
function navSettings(snapshot: PublishedSiteSnapshot) {
  const nav = snapshot.sections.nav;
  const hidden = new Set(nav?.hidden ?? []);
  return {
    shown: (key: string) => !hidden.has(key),
    label: (key: string, fallback: string) => nav?.labels?.[key]?.trim() || fallback,
    highlight: nav?.contactHighlight !== false,
  };
}

/** Entries of a site with further pages or a blog, and the one the reader is on. With further
 * pages: the pages in order. A one-pager with a blog keeps its section links (from a blog page
 * they lead back to the home page) instead of a lone „Startseite“. The blog comes last. */
function navEntries(
  snapshot: PublishedSiteSnapshot,
  links: SiteLinks,
  mode: SiteRenderMode,
  pageId: string | undefined,
  inBlog: boolean
): { entries: NavEntry[]; current: string } {
  const copy = siteCopy(snapshot.locale, pageLanguage(links));
  const settings = navSettings(snapshot);
  const home = snapshot.sections.pages[0]!;
  const further = furtherPages(snapshot);
  const blog =
    links.blog && settings.shown('blog')
      ? [
          {
            id: BLOG_ENTRY,
            href: links.blog.index,
            label: settings.label('blog', copy.blog),
            page: false,
          },
        ]
      : [];
  const current = inBlog ? BLOG_ENTRY : sitePageOf(snapshot, pageId).id;
  if (further.length > 0) {
    const pages = [home, ...further]
      .filter((page) => settings.shown(page.id))
      .map((page, i) => ({
        id: page.id,
        href: page === home ? links.home : links.page(page.slug),
        label: settings.label(page.id, page === home ? copy.navHome : page.title),
        page: true,
      }));
    return { entries: [...pages, ...blog], current };
  }
  const homeBlocks = visibleBlocks(snapshot, mode, false, home.id);
  const base = inBlog ? links.home : '';
  const sections = NAV_TARGETS.filter(
    ([type]) =>
      type !== 'contact' && settings.shown(type) && homeBlocks.some((block) => block.type === type)
  ).map(([type, label]) => ({
    id: `#${SECTION_ANCHORS[type]}`,
    href: `${base}#${SECTION_ANCHORS[type]}`,
    label: settings.label(type, copy[label]),
    page: false,
  }));
  return { entries: [...sections, ...blog], current };
}

function PagesNav({
  snapshot,
  links,
  visible,
  pageId,
  mode,
  inBlog,
}: {
  snapshot: PublishedSiteSnapshot;
  links: SiteLinks;
  visible: readonly SiteBlock[];
  pageId: string | undefined;
  mode: SiteRenderMode;
  inBlog: boolean;
}) {
  const copy = siteCopy(snapshot.locale, pageLanguage(links));
  const home = snapshot.sections.pages[0]!;
  const { entries, current } = navEntries(snapshot, links, mode, pageId, inBlog);
  const contactHere = visible.some((block) => block.type === 'contact');
  const contactHome =
    current !== home.id &&
    visibleBlocks(snapshot, mode, false, home.id).some((block) => block.type === 'contact');
  const settings = navSettings(snapshot);
  const contact = !settings.shown('contact')
    ? null
    : contactHere
      ? `#${SECTION_ANCHORS.contact}`
      : contactHome
        ? `${links.home}#${SECTION_ANCHORS.contact}`
        : null;
  if (entries.length === 0 && contact === null) return null;
  const list = (className: string) => (
    <ul className={className}>
      {entries.map((entry) => (
        <li key={entry.id}>
          <a
            href={entry.href}
            {...(entry.page ? { 'data-site-page': entry.id } : {})}
            {...(entry.id === current ? { 'aria-current': 'page' as const } : {})}
            className={NAV_LINK}
          >
            {entry.label}
          </a>
        </li>
      ))}
      {contact !== null && (
        <li>
          <a href={contact} className={settings.highlight ? `${NAV_CTA} site:md:ms-2` : NAV_LINK}>
            {settings.label('contact', copy.navContact)}
          </a>
        </li>
      )}
    </ul>
  );

  return (
    <>
      <nav aria-label={copy.pagesNav} className="site:hidden site:md:block">
        {list('site:flex site:flex-wrap site:items-center site:gap-x-1 site:gap-y-1')}
      </nav>
      <details className="site:basis-full site:md:hidden">
        <summary className={MENU_SUMMARY}>{copy.menu}</summary>
        <nav aria-label={copy.pagesMenuNav}>
          {list('site:flex site:flex-col site:items-start site:gap-y-1 site:pb-3')}
        </nav>
      </details>
    </>
  );
}

/**
 * Plain links in a `<details>`: works without a script, by keyboard and by touch. The header shows
 * only the flag of the current language; Leichte Sprache has none and is German.
 */
function LanguageMenu({ snapshot, links }: { snapshot: PublishedSiteSnapshot; links: SiteLinks }) {
  const entries = headerLanguages(links);
  if (!links.languages || entries.length === 0) return null;
  const { current } = links.languages;
  const copy = siteCopy(snapshot.locale, pageLanguage(links));
  return (
    <details data-language-menu="" className="site:relative site:md:ms-auto">
      <summary className={`${MENU_SUMMARY} site:min-w-11 site:justify-center`}>
        <span className="site:sr-only">{`${copy.languageMenu}: ${current.name}`}</span>
        <span aria-hidden="true" className="site:text-[1.5rem] site:leading-none">
          {current.flag ?? entries[0]!.flag}
        </span>
      </summary>
      <ul
        data-ground="paper"
        className="site:absolute site:end-0 site:top-full site:z-20 site:flex site:w-max site:max-w-[calc(100vw-2.5rem)] site:flex-col site:rounded-card site:border site:border-ink/15 site:py-2"
      >
        {entries.map((entry) => (
          <li key={entry.code}>
            <a
              href={entry.href}
              hrefLang={entry.code}
              lang={entry.code}
              {...(entry.code === current.code ? { 'aria-current': 'page' as const } : {})}
              className={`${NAV_LINK} site:w-full site:gap-3 site:px-4 site:aria-[current=page]:underline`}
            >
              <span aria-hidden="true">{entry.flag}</span>
              {entry.name}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function SiteHeader({
  snapshot,
  links,
  visible,
  backHome,
  pageId,
  mode,
  overPhoto = false,
  inBlog = false,
}: {
  snapshot: PublishedSiteSnapshot;
  links: SiteLinks;
  visible: readonly SiteBlock[];
  backHome: string | null;
  pageId?: string | undefined;
  mode: SiteRenderMode;
  /** Lies transparent over the hero photo, white on a black band (photoContrast.vitest.ts). */
  overPhoto?: boolean;
  /** A page of the blog: its entry is the current one. */
  inBlog?: boolean;
}) {
  const copy = siteCopy(snapshot.locale, pageLanguage(links));
  const hasLanguageMenu = headerLanguages(links).length > 0;
  const hasPages = furtherPages(snapshot).length > 0 || links.blog !== null;
  // The first block of each type is the one its anchor names.
  const settings = navSettings(snapshot);
  const targets = NAV_TARGETS.filter(
    ([type]) => settings.shown(type) && visible.some((block) => block.type === type)
  );
  const name = snapshot.site_title.trim();

  // As on gruene.de, the header is white in every variant (a stored `sections.header` is no longer
  // read) and the sunflower sits in a deep green square flush with the top edge. The Austrian party
  // does not use the sunflower.
  const sunflower = snapshot.locale === 'de-DE';

  return (
    <header
      {...(overPhoto
        ? {
            'data-ground': 'photo',
            'data-over-photo': '',
            className: 'site:absolute site:inset-x-0 site:top-0 site:z-10',
          }
        : { 'data-ground': HEADER_GROUND })}
    >
      {overPhoto && (
        <div
          aria-hidden="true"
          className="site:pointer-events-none site:absolute site:inset-x-0 site:top-0 site:h-[260%] site-hero-header-scrim"
        />
      )}
      <div
        className={`${
          // Over the photo the header spans the full width, the sunflower free on the dark band.
          overPhoto ? HEADER_OVER_PHOTO : `${CONTAINER} ${sunflower ? '' : 'site:py-4'}`
        } site:flex site:flex-wrap site:items-center site:justify-between site:gap-x-8 site:gap-y-3`}
      >
        <div
          className={`site:flex site:min-w-0 site:items-center site:gap-4 site:md:gap-6 ${
            // Beside the language menu a long name wraps instead of pushing the menu down.
            hasLanguageMenu ? 'site:flex-1 site:md:flex-none' : ''
          }`}
        >
          {sunflower &&
            (overPhoto ? (
              // On the band the yellow keeps 3:1 against a white photo (photoContrast.vitest.ts).
              <Sunflower
                className={`site:size-12 site:shrink-0 site:md:size-16 ${SUNFLOWER_YELLOW}`}
              />
            ) : (
              <span
                data-ground="deep"
                className="site:flex site:size-16 site:shrink-0 site:items-center site:justify-center site:md:size-23"
              >
                <Sunflower className={`site:size-11 site:md:size-15 ${SUNFLOWER_YELLOW}`} />
              </span>
            ))}
          <div className={`site:min-w-0 ${sunflower && !overPhoto ? 'site:py-2' : ''}`}>
            {name !== '' && (
              <p className="site:font-display site:text-[1.25rem] site:leading-[1.1] site:text-heading site:line-clamp-2 site:wrap-anywhere site:md:text-[1.5rem]">
                {name}
              </p>
            )}
            <p className="site:text-small">
              <bdi lang="de">{copy.partyShort}</bdi>
            </p>
          </div>
        </div>
        <LanguageMenu snapshot={snapshot} links={links} />
        {backHome !== null ? (
          <a
            href={backHome}
            // On a phone it gets its own row beside the menu, flush with the name's column.
            className={`${NAV_LINK} ${hasLanguageMenu ? 'site:max-md:-ms-3 site:max-md:basis-full' : ''}`}
          >
            {copy.backHome}
          </a>
        ) : hasPages ? (
          <PagesNav
            snapshot={snapshot}
            links={links}
            visible={visible}
            pageId={pageId}
            mode={mode}
            inBlog={inBlog}
          />
        ) : (
          targets.length > 0 && (
            // On a phone the header shows only the name: a lone contact button beside it either
            // wraps into a second row or crowds the name, and the contact block is a scroll away.
            <nav aria-label={copy.sectionNav} className="site:hidden site:md:block">
              <ul className="site:flex site:flex-wrap site:items-center site:gap-x-1 site:gap-y-1">
                {targets.map(([id, label]) => (
                  <li key={id}>
                    <a
                      href={`#${SECTION_ANCHORS[id]}`}
                      className={
                        id === 'contact' && settings.highlight ? `${NAV_CTA} site:ms-2` : NAV_LINK
                      }
                    >
                      {settings.label(id, copy[label])}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )
        )}
      </div>
    </header>
  );
}
