/** @jsxRuntime automatic @jsxImportSource react */
import { isRichTextDocEmpty, type PublishedSiteSnapshot } from '@gruenerator/contracts';

import { siteCopy } from '../../model/copy.js';
import { type FormatLink, formatLinks, nameLines } from '../../model/format.js';
import { visibleBlocks } from '../../model/visibility.js';
import { contactEntries } from '../ContactLinks.js';
import { blockField, itemField } from '../layout.js';
import { SiteRichText } from '../SiteRichText.js';

/** The block „Meine Themen“ with the themes that have a title; null without any. */
function formatThemes(snapshot: PublishedSiteSnapshot) {
  for (const block of visibleBlocks(snapshot, 'public')) {
    if (block.type !== 'themes') continue;
    const items = block.items.filter((item) => item.title.trim() !== '');
    if (items.length > 0) return { block, items };
  }
  return null;
}

export type ThemeGroup = NonNullable<ReturnType<typeof formatThemes>>;
export type LinkRow = { id: string } & ({ link: FormatLink } | { themes: ThemeGroup });

/** The rows of a link page with fixed links: the themes follow the second link. */
export function linkRows(snapshot: PublishedSiteSnapshot): LinkRow[] {
  const rows: LinkRow[] = formatLinks(snapshot).map((link) => ({ id: link.id, link }));
  const themes = formatThemes(snapshot);
  if (themes) rows.splice(2, 0, { id: themes.block.id, themes });
  return rows;
}

export function ThemeList({
  snapshot,
  themes,
}: {
  snapshot: PublishedSiteSnapshot;
  themes: ThemeGroup;
}) {
  const { block, items } = themes;
  return (
    <ul className="site-format-panel site:flex site:flex-col site:gap-4">
      {items.map((theme) => (
        <li key={theme.id}>
          <p
            data-field={itemField(block, theme.id, 'title')}
            className="site:text-body site:font-[700] site:break-words"
          >
            {theme.title.trim()}
          </p>
          {!isRichTextDocEmpty(theme.content) && (
            <SiteRichText
              content={theme.content}
              headingOffset={2}
              field={itemField(block, theme.id, 'content')}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

export function ThemesTitle({
  snapshot,
  themes,
}: {
  snapshot: PublishedSiteSnapshot;
  themes: ThemeGroup;
}) {
  return (
    <span data-field={blockField(themes.block, 'title')}>
      {themes.block.title?.trim() || siteCopy(snapshot.locale).themesHeading}
    </span>
  );
}

const ICON = {
  'aria-hidden': true,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

export function ArrowIcon({ className }: { className: string }) {
  return (
    <svg {...ICON} strokeWidth="2.6" className={className}>
      <path d="M3 12h17M13 5l7 7-7 7" />
    </svg>
  );
}

export function ChevronIcon({ className }: { className: string }) {
  return (
    <svg {...ICON} strokeWidth="2.4" className={className}>
      <path d="M6 9.5l6 6 6-6" />
    </svg>
  );
}

/** Hidden until `siteShare.ts` shows it: without the script it could do nothing. */
export function ShareButton({ snapshot, url }: { snapshot: PublishedSiteSnapshot; url: string }) {
  return (
    <>
      <span role="status" data-site-share-status="" className="site:text-small" />
      <button
        type="button"
        hidden
        data-site-share=""
        data-share-url={url}
        data-share-title={nameLines(snapshot.site_title).join(' ')}
        aria-label="Seite teilen"
        className="site:flex site:size-12 site:shrink-0 site:cursor-pointer site:items-center site:justify-center site:rounded-pill"
      >
        <svg {...ICON} strokeWidth="1.8" className="site:size-6">
          <path d="M12 15V3.5M7.5 8L12 3.5 16.5 8M5 12.5V18a2.5 2.5 0 0 0 2.5 2.5h9A2.5 2.5 0 0 0 19 18v-5.5" />
        </svg>
      </button>
    </>
  );
}

/** E-mail, phone and social media as plain icons. */
export function ChannelIcons({
  snapshot,
  className = '',
}: {
  snapshot: PublishedSiteSnapshot;
  className?: string;
}) {
  const entries = contactEntries(snapshot, siteCopy(snapshot.locale), false);
  if (entries.length === 0) return null;
  return (
    <ul
      data-field="social_links"
      className={`site:flex site:max-w-full site:flex-wrap site:gap-1 ${className}`}
    >
      {entries.map(({ key, field, href, label, Icon }) => (
        <li key={key}>
          <a
            href={href ?? undefined}
            aria-label={label}
            title={label}
            data-field={field}
            className="site:flex site:size-12 site:items-center site:justify-center site:rounded-pill"
          >
            <Icon aria-hidden className="site:size-6" />
          </a>
        </li>
      ))}
    </ul>
  );
}
