/** @jsxRuntime automatic @jsxImportSource react */
import { stripGreeting } from '@gruenerator/contracts';

import { cardContacts, CardQr, ShareButton } from './CardParts.js';
import { DownloadIcon } from './drawings.js';
import { type FormatDesignProps, FormatFooter, FormatPage } from './FormatPage.js';
import { SiteName } from './SiteName.js';

const ROW = 'site-plakat-row site:flex site:flex-1';
const COLUMN = `${ROW} site:flex-col site:justify-center site:gap-1.5`;
const BIG = 'site-plakat-big site:font-display site:leading-none';

/** A poster: the name large, one stripe per way to reach the person, the QR code always there. */
export function CardPlakat({ snapshot, format, links, data }: FormatDesignProps<'card'>) {
  const tagline = snapshot.tagline.trim();
  const intro = format.intro?.trim() ?? '';
  const { phone, mail, address } = cardContacts(snapshot, format);
  const stripes = [
    phone && { ...phone, field: 'contact_phone', verb: 'Anrufen', tone: 'gruen' },
    mail && { ...mail, field: 'contact_email', verb: 'Schreiben', tone: 'klee-hell' },
    address && { ...address, field: null, verb: 'Besuchen', tone: 'mint' },
  ].filter((stripe) => stripe !== null);

  return (
    <FormatPage snapshot={snapshot} links={links} design="card-plakat" tone="sand" footer={null}>
      <div
        {...(intro !== '' ? { 'data-mit': '' } : {})}
        className="site-plakat site:flex site:grow site:flex-col"
      >
        <header className="site-plakat-head site:flex site:flex-col site:justify-between site:gap-6 site:px-5 site:pt-8 site:pb-6 site:min-[53.75rem]:px-12 site:min-[53.75rem]:pt-14">
          <SiteName
            title={snapshot.site_title}
            face="display"
            className="site:leading-[0.86] site:tracking-[-0.01em]"
          />
          {intro !== '' && (
            <p
              data-intro=""
              className="site-plakat-say site:font-display site:leading-[1.06] site:text-balance"
            >
              {intro}
            </p>
          )}
          <div className="site:flex site:items-end site:justify-between site:gap-4">
            <div className="site:min-w-0">
              {tagline !== '' && (
                <p
                  data-field="tagline"
                  className="site:text-[1.1875rem] site:leading-[1.4] site:hyphens-auto site:[overflow-wrap:anywhere]"
                >
                  {tagline}
                </p>
              )}
              <ShareButton
                url={data.canonicalUrl}
                title={stripGreeting(snapshot.site_title.trim())}
                className="site:mt-2"
              />
            </div>
            <CardQr url={data.canonicalUrl} className="site-plakat-qr" />
          </div>
        </header>
        <nav
          aria-label="Kontakt"
          className="site-plakat-stripes site:flex site:flex-1 site:flex-col"
        >
          <a
            href={data.vcardHref}
            data-format-tone="tanne"
            className={`${ROW} site:items-center site:justify-between site:gap-4`}
          >
            <span className={BIG}>Speichern</span>
            <DownloadIcon size="site:size-8" />
          </a>
          {stripes.map(({ href, text, field, verb, tone }) => (
            <a
              key={href}
              href={href}
              {...(field ? { 'data-field': field } : {})}
              data-format-tone={tone}
              className={COLUMN}
            >
              <span className={BIG}>{verb}</span>
              <span className="site:text-[1.0625rem] site:leading-[1.3] site:[overflow-wrap:anywhere]">
                {text}
              </span>
            </a>
          ))}
        </nav>
        <FormatFooter snapshot={snapshot} links={links} className="site-plakat-legal" />
      </div>
    </FormatPage>
  );
}
