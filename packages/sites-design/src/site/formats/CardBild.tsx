/** @jsxRuntime automatic @jsxImportSource react */
import { stripGreeting } from '@gruenerator/contracts';

import { SiteImage } from '../SiteImage.js';

import { CardActions, FlipLink } from './CardActions.js';
import { cardContacts, CardQr, ShareButton, shownUrl } from './CardParts.js';
import { Landscape, MailIcon, PhoneIcon, PinIcon, QrIcon } from './drawings.js';
import { type FormatDesignProps, FormatFooter, FormatPage } from './FormatPage.js';
import { SiteName } from './SiteName.js';

const TILE =
  'site:flex site:min-h-21 site:flex-1 site:flex-col site:items-center site:justify-center site:gap-2 site:rounded-[1.5rem] site:text-[1rem] site:font-[700] site:motion-safe:transition-transform site:motion-safe:hover:-translate-y-0.5';

/** The person's photo over the whole screen, a drawn landscape without one. */
export function CardBild({ snapshot, format, links, data }: FormatDesignProps<'card'>) {
  const name = stripGreeting(snapshot.site_title.trim());
  const tagline = snapshot.tagline.trim();
  const intro = format.intro?.trim() ?? '';
  const photo = snapshot.profile_image;
  const { phone, mail, address } = cardContacts(snapshot, format);
  const tiles = [
    phone && { ...phone, field: 'contact_phone', verb: 'Anrufen', Icon: PhoneIcon },
    mail && { ...mail, field: 'contact_email', verb: 'Mailen', Icon: MailIcon },
    address && { ...address, field: null, verb: 'Besuchen', Icon: PinIcon },
  ].filter((tile) => tile !== null);

  return (
    <FormatPage snapshot={snapshot} links={links} design="card-bild" tone="tanne" footer={null}>
      <div className="site-bild site:relative site:flex site:grow site:flex-col">
        <div data-field="profile_image" className="site-bild-photo site:absolute site:inset-0">
          {photo !== '' ? (
            <SiteImage
              url={photo}
              slot="heroBackdrop"
              focus={snapshot.sections.profileImageFocus}
              className="site:size-full"
            />
          ) : (
            <Landscape />
          )}
        </div>
        {/* Clicks pass between the controls to the photo, where the editor opens its field. */}
        <section
          id="vorn"
          tabIndex={-1}
          className="site-card-side site-card-front site:pointer-events-none site:relative site:flex site:grow site:flex-col site:justify-between site:outline-none"
        >
          <div className="site:flex site:justify-end site:p-4">
            <FlipLink
              to="qr"
              className="site-bild-glass site:pointer-events-auto site:min-h-12 site:items-center site:gap-2.5 site:rounded-pill site:ps-3.5 site:pe-4.5 site:text-[1rem] site:font-[700]"
            >
              <QrIcon />
              QR-Code
            </FlipLink>
          </div>
          <div className="site-bild-text site:pointer-events-auto site:flex site:flex-col site:gap-4.5">
            <header>
              <SiteName
                title={snapshot.site_title}
                face="heading"
                className="site:leading-[0.96] site:tracking-[-0.04em]"
              />
              {tagline !== '' && (
                <p
                  data-field="tagline"
                  className="site:mt-3 site:text-[1.1875rem] site:leading-[1.4] site:[overflow-wrap:anywhere]"
                >
                  {tagline}
                </p>
              )}
              {intro !== '' && (
                <p
                  data-intro=""
                  className="site:mt-3 site:text-body site:leading-[1.45] site:text-pretty"
                >
                  {intro}
                </p>
              )}
            </header>
            {tiles.length > 0 && (
              <nav aria-label="Kontakt" className="site:flex site:gap-2.5">
                {tiles.map(({ href, text, field, verb, Icon }) => (
                  <a
                    key={href}
                    href={href}
                    aria-label={`${verb}: ${text}`}
                    {...(field ? { 'data-field': field } : {})}
                    data-format-tone="gruen"
                    className={TILE}
                  >
                    <Icon size="site:size-6.5" />
                    {verb}
                  </a>
                ))}
              </nav>
            )}
            <CardActions data={data} back={false} saveClassName="site:bg-ink site:text-ground" />
            <FormatFooter
              snapshot={snapshot}
              links={links}
              className="site-bild-legal site:-mt-2"
            />
          </div>
        </section>
        <section
          id="qr"
          tabIndex={-1}
          aria-label="QR-Code"
          className="site-card-side site-card-back site-bild-back site:relative site:grow site:flex-col site:justify-end site:outline-none"
        >
          <div
            data-format-tone="weiss"
            className="site-bild-sheet site:flex site:w-full site:flex-col site:items-center site:gap-5 site:rounded-[2.25rem] site:px-6 site:pt-8 site:pb-6 site:text-center"
          >
            <CardQr url={data.canonicalUrl} className="site:w-full site:max-w-70" />
            <p className="site:text-[1.1875rem] site:leading-[1.3] site:font-[700] site:[overflow-wrap:anywhere]">
              {shownUrl(data.canonicalUrl)}
            </p>
            <ShareButton url={data.canonicalUrl} title={name} className="site:justify-center" />
            <FlipLink
              to="vorn"
              className="site:min-h-15 site:w-full site:items-center site:justify-center site:rounded-pill site:bg-ink site:font-[700] site:text-ground"
            >
              Schließen
            </FlipLink>
          </div>
        </section>
      </div>
    </FormatPage>
  );
}
