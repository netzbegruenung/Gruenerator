/** @jsxRuntime automatic @jsxImportSource react */
import { type PublishedSiteSnapshot, type SiteCardFormat } from '@gruenerator/contracts';

import { safeHref, telHref } from '../../model/links.js';

import { QrCode } from './QrCode.js';

/** The ways to a person, each only when it leads somewhere. */
export function cardContacts(snapshot: PublishedSiteSnapshot, format: SiteCardFormat) {
  const phone = snapshot.contact_phone.trim();
  const email = snapshot.contact_email.trim();
  const address = format.address?.trim() ?? '';
  const tel = phone === '' ? null : telHref(phone);
  const mail = email === '' ? null : safeHref(`mailto:${email}`);
  return {
    phone: tel ? { href: tel, text: phone } : null,
    mail: mail ? { href: mail, text: email } : null,
    address:
      address === ''
        ? null
        : {
            href: `https://www.openstreetmap.org/search?query=${encodeURIComponent(address)}`,
            text: address,
          },
  };
}

/** The address of the page as people read it: no protocol, no trailing slash. */
export const shownUrl = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');

export function CardQr({ url, className }: { url: string; className?: string }) {
  return (
    <QrCode url={url} label={`QR-Code zu ${shownUrl(url)}`} {...(className ? { className } : {})} />
  );
}

/** Hidden until `client/siteShare.ts` finds a way to share. */
export function ShareButton({
  url,
  title,
  className = '',
}: {
  url: string;
  title: string;
  className?: string;
}) {
  return (
    <div className={`site:flex site:flex-wrap site:items-center site:gap-x-3 ${className}`}>
      <button
        type="button"
        hidden
        data-site-share
        data-share-url={url}
        data-share-title={title}
        className="site:flex site:min-h-11 site:cursor-pointer site:items-center site:rounded-pill site:border-2 site:border-current site:px-5 site:font-[700]"
      >
        Teilen
      </button>
      <span role="status" data-site-share-status className="site:text-small" />
    </div>
  );
}
