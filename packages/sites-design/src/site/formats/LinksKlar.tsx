/** @jsxRuntime automatic @jsxImportSource react */
import { type PublishedSiteSnapshot } from '@gruenerator/contracts';

import { nameLines } from '../../model/format.js';
import { SiteImage } from '../SiteImage.js';

import { type FormatDesignProps, FormatPage, type FormatTone } from './FormatPage.js';
import {
  ChannelIcons,
  ChevronIcon,
  type LinkRow,
  linkRows,
  ShareButton,
  ThemeList,
  ThemesTitle,
} from './LinksParts.js';

/** The page, the cards on it and the second of the two links below the articles. */
const TONES = {
  hell: { page: 'sand', card: 'weiss', second: 'tanne' },
  leuchtend: { page: 'eukalyptus', card: 'nebel', second: 'nebel' },
  dunkel: { page: 'tanne', card: 'dunkelgruen', second: 'dunkelgruen' },
} as const satisfies Record<PublishedSiteSnapshot['variant'], Record<string, FormatTone>>;

const LIFT =
  'site:motion-safe:transition-transform site:motion-safe:duration-[180ms] site:motion-safe:hover:-translate-y-0.5';
// Inside the area: a card's focus colour does not reach 3:1 on the page around it.
const INSET = 'site:focus-visible:outline-offset-[-6px]';
const PILL =
  'site:flex site:min-h-15 site:items-center site:justify-center site:rounded-[1.875rem] site:px-6 site:py-3 site:text-center site:break-words';

function Row({
  snapshot,
  row,
  main,
  card,
}: {
  snapshot: PublishedSiteSnapshot;
  row: LinkRow;
  main: boolean;
  card: FormatTone;
}) {
  if ('link' in row) {
    const { href, label, field } = row.link;
    return (
      <a
        href={href}
        data-field={field}
        {...(main ? {} : { 'data-format-tone': card })}
        className={`${PILL} ${LIFT} ${main ? 'site:bg-action site:font-[700] site:text-action-ink' : INSET}`}
      >
        {label}
      </a>
    );
  }
  return (
    <div data-format-tone={card} className="site:rounded-[1.875rem]">
      <details className="site:group">
        <summary
          className={`site-format-summary site:relative site:cursor-pointer site:px-14 ${PILL} ${INSET}`}
        >
          <ThemesTitle snapshot={snapshot} themes={row.themes} />
          <ChevronIcon className="site:absolute site:end-6 site:size-5 site:group-open:rotate-180" />
        </summary>
        <div className="site:px-6 site:pb-5 site:text-center">
          <ThemeList snapshot={snapshot} themes={row.themes} />
        </div>
      </details>
    </div>
  );
}

export function LinksKlar({ snapshot, links, data }: FormatDesignProps<'links'>) {
  const tones = TONES[snapshot.variant];
  const name = nameLines(snapshot.site_title).join(' ');
  const tagline = snapshot.tagline.trim();
  const rows = linkRows(snapshot);
  const columns =
    rows.length > 0
      ? 'site:min-[53.75rem]:grid site:min-[53.75rem]:max-w-[65rem] site:min-[53.75rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] site:min-[53.75rem]:content-center site:min-[53.75rem]:items-center site:min-[53.75rem]:gap-[5.5rem] site:min-[53.75rem]:px-12 site:min-[53.75rem]:pt-18'
      : '';
  const start = rows.length > 0;

  return (
    <FormatPage snapshot={snapshot} links={links} design="links-klar" tone={tones.page}>
      <div className="site:relative site:flex site:grow site:flex-col">
        <div className="site:absolute site:end-3 site:top-3 site:flex site:items-center site:gap-1">
          <ShareButton snapshot={snapshot} url={data.canonicalUrl} />
        </div>
        <div
          className={`site:mx-auto site:flex site:w-full site:max-w-[28.75rem] site:grow site:flex-col site:gap-8 site:px-6 site:pt-16 site:pb-6 ${columns}`}
        >
          <header
            className={`site:flex site:flex-col site:items-center site:text-center ${start ? 'site:min-[53.75rem]:items-start site:min-[53.75rem]:text-start' : ''}`}
          >
            {snapshot.profile_image !== '' && (
              <SiteImage
                url={snapshot.profile_image}
                slot="portrait"
                field="profile_image"
                focus={snapshot.sections.profileImageFocus}
                className={`site:mb-5 site:size-29 site:rounded-pill ${start ? 'site:min-[53.75rem]:size-52' : ''}`}
              />
            )}
            <h1
              data-field="site_title"
              className={`site:max-w-full site:font-heading site:text-[2rem] site:leading-[1.08] site:font-[700] site:tracking-[-0.025em] site:break-words site:hyphens-auto ${start ? 'site:min-[53.75rem]:text-[3.25rem]' : ''}`}
            >
              {name}
            </h1>
            {tagline !== '' && (
              <p
                data-field="tagline"
                className="site:mt-2 site:max-w-full site:text-[1.0625rem] site:leading-[1.45] site:break-words"
              >
                {tagline}
              </p>
            )}
            <ChannelIcons
              snapshot={snapshot}
              className={`site:mt-3.5 site:justify-center ${start ? 'site:min-[53.75rem]:-ms-3 site:min-[53.75rem]:justify-start' : ''}`}
            />
          </header>
          {rows.length > 0 && (
            <ul data-links="" className="site:flex site:flex-col site:gap-3">
              {rows.map((row, i) => (
                <li key={row.id}>
                  <Row
                    snapshot={snapshot}
                    row={row}
                    main={i === 0 && 'link' in row}
                    card={tones.card}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </FormatPage>
  );
}
