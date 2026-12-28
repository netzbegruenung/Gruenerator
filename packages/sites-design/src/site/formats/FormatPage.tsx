/** @jsxRuntime automatic @jsxImportSource react */
import { type ReactNode } from 'react';

import { type PublishedSiteSnapshot, type SiteFormat } from '@gruenerator/contracts';

import { siteCopy } from '../../model/copy.js';
import { type SiteFormatData } from '../../model/format.js';
import { type SiteLinks } from '../../model/paths.js';
import { type SiteRenderMode } from '../../model/visibility.js';
import { SKIP_LINK } from '../layout.js';

/** A coloured area of a form; `tokens.css` sets its roles. Areas nest: a card on a page. */
export type FormatTone =
  | 'sand'
  | 'tanne'
  | 'dunkelgruen'
  | 'gruen'
  | 'eukalyptus'
  | 'nebel'
  | 'mint'
  | 'mint-hell'
  | 'klee-hell'
  | 'weiss';

/** What every design draws from. */
export interface FormatDesignProps<K extends SiteFormat['kind']> {
  snapshot: PublishedSiteSnapshot;
  format: Extract<SiteFormat, { kind: K }>;
  links: SiteLinks;
  data: SiteFormatData;
  mode: SiteRenderMode;
}

const LEGAL_LINK =
  'site:inline-flex site:min-h-11 site:items-center site:text-ink site:hover:underline site:hover:underline-offset-4';

export function FormatFooter({
  snapshot,
  links,
  className = '',
}: {
  snapshot: PublishedSiteSnapshot;
  links: SiteLinks;
  className?: string;
}) {
  const copy = siteCopy(snapshot.locale);
  const items = [
    { href: links.impressum, label: copy.impressum },
    { href: links.datenschutz, label: copy.datenschutz },
    ...(links.report !== null ? [{ href: links.report, label: copy.report }] : []),
  ];
  return (
    <footer className={className}>
      <nav aria-label={copy.legalNav}>
        <ul className="site:flex site:flex-wrap site:justify-center site:gap-x-6 site:px-6 site:py-2 site:text-small">
          {items.map((item) => (
            <li key={item.label}>
              <a href={item.href} className={LEGAL_LINK}>
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}

/** The frame of a link page or business card: skip link, content and the legal links. */
export function FormatPage({
  snapshot,
  links,
  design,
  tone,
  footer,
  children,
}: {
  snapshot: PublishedSiteSnapshot;
  links: SiteLinks;
  /** `<kind>-<design>`, for the stylesheet of the design. */
  design: `${SiteFormat['kind']}-${SiteFormat['design']}`;
  tone: FormatTone;
  /** Null when the design draws `FormatFooter` itself. */
  footer?: null;
  children: ReactNode;
}) {
  return (
    <div
      data-format={design}
      data-format-tone={tone}
      className="site:flex site:min-h-dvh site:flex-col"
    >
      <a href="#inhalt" data-ground="paper" className={SKIP_LINK}>
        {siteCopy(snapshot.locale).skipLink}
      </a>
      <main
        id="inhalt"
        tabIndex={-1}
        className="site:flex site:grow site:flex-col site:outline-none"
      >
        {children}
      </main>
      {footer !== null && <FormatFooter snapshot={snapshot} links={links} />}
    </div>
  );
}
