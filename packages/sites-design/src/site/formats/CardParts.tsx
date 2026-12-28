/** @jsxRuntime automatic @jsxImportSource react */
import { type PublishedSiteSnapshot, type SiteCardFormat } from '@gruenerator/contracts';

import { nameLines } from '../../model/format.js';
import { safeHref, telHref } from '../../model/links.js';

import { QrCode } from './QrCode.js';

/**
 * A name is set as large as a phone allows; a long word steps the size down
 * (`data-name-size` in format-cards.css), as a stylesheet cannot measure text.
 */
export function CardName({ title, className = '' }: { title: string; className?: string }) {
  const lines = nameLines(title);
  const longest = Math.max(
    0,
    ...lines.flatMap((line) => line.split(/[\s-]+/)).map((w) => w.length)
  );
  return (
    <h1
      data-field="site_title"
      data-name-size={longest > 11 ? 's' : longest > 7 ? 'm' : 'l'}
      className={`site-card-name site:hyphens-auto site:[overflow-wrap:anywhere] ${className}`}
    >
      {lines.map((line, i) => (
        <span key={line} className="site:block">
          {i > 0 && ' '}
          {line}
        </span>
      ))}
    </h1>
  );
}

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
        className="site:flex site:min-h-11 site:cursor-pointer site:items-center site:rounded-pill site:border-2 site:border-current site:px-5 site:font-bold"
      >
        Teilen
      </button>
      <span role="status" data-site-share-status className="site:text-small" />
    </div>
  );
}
