/** @jsxRuntime automatic @jsxImportSource react */
import { type PublishedSiteSnapshot, sitesSocialPlatformSchema } from '@gruenerator/contracts';

import { siteCopy } from '../../model/copy.js';
import { nameLines } from '../../model/format.js';
import { contactEntries } from '../ContactLinks.js';
import { PortraitPlaceholder } from '../PortraitPlaceholder.js';
import { SiteImage } from '../SiteImage.js';

import { type FormatDesignProps, FormatPage, type FormatTone } from './FormatPage.js';

const HALF_TONES: readonly FormatTone[] = ['mint', 'tanne', 'mint-hell', 'sand'];

const TILE =
  'site:flex site:min-w-0 site:flex-col site:justify-between site:gap-3 site:rounded-[1.75rem] site:p-5 site:font-[700] site:break-words site:focus-visible:outline-offset-[-6px] site:motion-safe:transition-transform site:motion-safe:duration-200 site:motion-safe:hover:scale-[1.015]';

/** The column span of each half tile, so that neither grid keeps a hole in its last row. */
function halfSpan(index: number, count: number): string {
  const last = index === count - 1;
  const mobile = last && count % 2 === 1 ? 'site:col-span-2' : 'site:col-span-1';
  const rest = count % 4;
  let wide = 'site:min-[53.75rem]:col-span-1';
  if (last && rest === 1) wide = 'site:min-[53.75rem]:col-span-4';
  else if ((rest === 2 && index >= count - 2) || (rest === 3 && last))
    wide = 'site:min-[53.75rem]:col-span-2';
  return `${mobile} ${wide}`;
}

/** The social profiles come first: the first tile is the large one. */
function channels(snapshot: PublishedSiteSnapshot) {
  const social: readonly string[] = sitesSocialPlatformSchema.options;
  const entries = contactEntries(snapshot, siteCopy(snapshot.locale), false);
  return [
    ...entries.filter((entry) => social.includes(entry.key)),
    ...entries.filter((entry) => !social.includes(entry.key)),
  ];
}

function instagramName(href: string): string | null {
  const url = new URL(href);
  const name = url.pathname.split('/')[1];
  return /(^|\.)instagram\.com$/.test(url.hostname) && name ? `@${name}` : null;
}

export function LinksKacheln({ snapshot, links }: FormatDesignProps<'links'>) {
  const copy = siteCopy(snapshot.locale);
  const tagline = snapshot.tagline.trim();
  const entries = channels(snapshot);
  const halves = entries.length - 1;

  return (
    <FormatPage snapshot={snapshot} links={links} design="links-kacheln" tone="weiss">
      <div className="site:mx-auto site:grid site:w-full site:max-w-[30rem] site:auto-rows-[minmax(9.75rem,auto)] site:grid-cols-2 site:content-start site:gap-3 site:px-4 site:pt-4 site:min-[53.75rem]:max-w-[70rem] site:min-[53.75rem]:auto-rows-[minmax(13rem,auto)] site:min-[53.75rem]:grid-cols-4 site:min-[53.75rem]:gap-4 site:min-[53.75rem]:px-10 site:min-[53.75rem]:pt-10">
        <div
          data-format-tone="mint-hell"
          className="site:relative site:col-span-2 site:row-span-2 site:overflow-hidden site:rounded-[1.75rem]"
          {...(snapshot.profile_image === '' ? { 'data-field': 'profile_image' } : {})}
        >
          {snapshot.profile_image === '' ? (
            <PortraitPlaceholder className="site:size-full" />
          ) : (
            <SiteImage
              url={snapshot.profile_image}
              slot="portrait"
              field="profile_image"
              focus={snapshot.sections.profileImageFocus}
              className="site:absolute site:inset-0"
            />
          )}
        </div>
        <header
          data-format-tone="sand"
          className={`site:col-span-2 site:flex site:min-w-0 site:flex-col site:justify-between site:gap-3 site:rounded-[1.75rem] site:p-5 ${entries.length === 0 ? 'site:min-[53.75rem]:row-span-2' : ''}`}
        >
          <h1
            data-field="site_title"
            className="site:font-heading site:text-[2.375rem] site:leading-[1.02] site:font-[700] site:tracking-[-0.03em] site:break-words site:hyphens-auto site:min-[53.75rem]:text-[3.25rem]"
          >
            {nameLines(snapshot.site_title).join(' ')}
          </h1>
          {tagline !== '' && (
            <p
              data-field="tagline"
              className="site:text-[1.0625rem] site:leading-[1.4] site:break-words"
            >
              {tagline}
            </p>
          )}
        </header>
        {/* `contents`: the tiles are cells of the grid above. */}
        {entries.length > 0 && (
          <ul data-field="social_links" className="site:contents">
            {entries.map(({ key, field, href, label, Icon }, i) => {
              const wide = i === 0;
              const handle = key === 'instagram' && href ? instagramName(href) : null;
              const spoken = key === 'mail' || key === 'phone';
              return (
                <li
                  key={key}
                  className={`site:flex site:min-w-0 ${wide ? 'site:col-span-2' : halfSpan(i - 1, halves)}`}
                >
                  <a
                    href={href ?? undefined}
                    data-field={field}
                    data-tile={wide ? 'wide' : 'half'}
                    data-format-tone={wide ? 'gruen' : HALF_TONES[(i - 1) % HALF_TONES.length]}
                    {...(spoken ? { 'aria-label': label } : {})}
                    className={`site:grow ${TILE}`}
                  >
                    <Icon aria-hidden className="site:size-11" />
                    <span className="site:flex site:flex-wrap site:items-baseline site:justify-between site:gap-x-3 site:text-[1.1875rem] site:leading-tight">
                      {key === 'mail' ? copy.email : key === 'phone' ? copy.phone : label}
                      {handle && <span className="site:text-body site:font-[400]">{handle}</span>}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </FormatPage>
  );
}
