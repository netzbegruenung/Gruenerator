/** @jsxRuntime automatic @jsxImportSource react */
import { stripGreeting } from '@gruenerator/contracts';

import { CardActions } from './CardActions.js';
import { cardContacts, CardQr, ShareButton, shownUrl } from './CardParts.js';
import { CardMotif, MailIcon, PhoneIcon, PinIcon } from './drawings.js';
import { type FormatDesignProps, FormatFooter, FormatPage } from './FormatPage.js';
import { SiteName } from './SiteName.js';

const ROW = 'site:flex site:min-h-11.5 site:items-center site:gap-3.5 site:font-[700]';

/** A card that fills the phone and turns over to its QR code. */
export function CardKarte({ snapshot, format, links, data }: FormatDesignProps<'card'>) {
  const name = stripGreeting(snapshot.site_title.trim());
  const tagline = snapshot.tagline.trim();
  const intro = format.intro?.trim() ?? '';
  const { phone, mail, address } = cardContacts(snapshot, format);
  const rows = [
    phone && { ...phone, field: 'contact_phone', Icon: PhoneIcon },
    mail && { ...mail, field: 'contact_email', Icon: MailIcon },
    address && { ...address, field: null, Icon: PinIcon },
  ].filter((row) => row !== null);

  return (
    <FormatPage snapshot={snapshot} links={links} design="card-karte" tone="sand" footer={null}>
      <div
        data-format-tone="klee-hell"
        {...(intro !== '' ? { 'data-mit': '' } : {})}
        className="site-karte site:flex site:w-full site:grow site:flex-col"
      >
        <section
          id="vorn"
          tabIndex={-1}
          data-format-tone="gruen"
          className="site-card-side site-card-front site:relative site:flex site:grow site:flex-col site:outline-none"
        >
          <CardMotif shape="quer" />
          <header className="site-card-head site:relative site:px-6 site:pt-13">
            <SiteName
              title={snapshot.site_title}
              face="heading"
              className="site:leading-[0.95] site:tracking-[-0.04em]"
            />
            {tagline !== '' && (
              <p
                data-field="tagline"
                className="site:mt-3.5 site:text-[1.25rem] site:leading-[1.35] site:[overflow-wrap:anywhere]"
              >
                {tagline}
              </p>
            )}
            {intro !== '' && (
              <p
                data-intro=""
                className="site:mt-3.5 site:max-w-110 site:text-body site:leading-[1.45] site:text-pretty"
              >
                {intro}
              </p>
            )}
          </header>
          <CardMotif shape="hoch" />
          {rows.length > 0 && (
            <address
              data-format-tone="klee-hell"
              className="site-card-contacts site:relative site:flex site:flex-col site:items-start site:px-6 site:pb-3 site:text-body site:not-italic"
            >
              {rows.map(({ href, text, field, Icon }) => (
                <a
                  key={href}
                  href={href}
                  {...(field ? { 'data-field': field } : {})}
                  className={ROW}
                >
                  <Icon />
                  <span className="site:min-w-0 site:[overflow-wrap:anywhere]">{text}</span>
                </a>
              ))}
            </address>
          )}
        </section>
        <section
          id="qr"
          tabIndex={-1}
          aria-label="QR-Code"
          data-format-tone="weiss"
          className="site-card-side site-card-back site:grow site:flex-col site:items-center site:justify-center site:gap-7 site:px-6 site:pt-14 site:pb-6 site:outline-none"
        >
          <CardQr url={data.canonicalUrl} className="site-card-qr site:w-full site:max-w-75" />
          <div className="site:flex site:w-full site:max-w-75 site:min-w-0 site:flex-col site:gap-2">
            <p className="site:font-heading site:text-[2.5rem] site:leading-none site:font-[700] site:tracking-[-0.03em] site:text-accent site:hyphens-auto site:[overflow-wrap:anywhere]">
              {name}
            </p>
            <p className="site:text-[1.1875rem] site:leading-[1.4] site:[overflow-wrap:anywhere]">
              {shownUrl(data.canonicalUrl)}
            </p>
            <ShareButton url={data.canonicalUrl} title={name} />
          </div>
        </section>
        <div className="site-card-bottom site:relative site:px-6">
          <CardActions data={data} back />
          <FormatFooter snapshot={snapshot} links={links} className="site-card-legal" />
        </div>
      </div>
    </FormatPage>
  );
}
