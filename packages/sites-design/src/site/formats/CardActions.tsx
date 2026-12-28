/** @jsxRuntime automatic @jsxImportSource react */
import { type ReactNode } from 'react';

import { type SiteFormatData } from '../../model/format.js';

import { QrIcon } from './drawings.js';

/**
 * A link to the card's other side: an anchor and `:target`, so it works without a script and
 * focus lands on the side shown.
 */
export function FlipLink({
  to,
  className = '',
  children,
}: {
  to: 'vorn' | 'qr';
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={`#${to}`}
      data-site-flip
      className={`${to === 'qr' ? 'site-flip-open' : 'site-flip-close'} ${className}`}
    >
      {children}
    </a>
  );
}

const PILL =
  'site:min-h-15 site:items-center site:justify-center site:rounded-pill site:text-center site:leading-[1.25] site:font-[700]';

/**
 * „Kontakt speichern“ and, where `back` is set, the button to the QR side and back. The design
 * colours the save button; the flip button is an outline in the text colour.
 */
export function CardActions({
  data,
  back,
  saveClassName = 'site:bg-action site:text-action-ink',
}: {
  data: SiteFormatData;
  back: boolean;
  saveClassName?: string;
}) {
  const flip = `${PILL} site:min-w-31 site:gap-2 site:border-2 site:border-ink site:px-5`;
  return (
    <div className="site-card-actions site:grid site:grid-cols-[minmax(0,1fr)_auto] site:gap-2.5">
      <a
        href={data.vcardHref}
        className={`site:flex site:px-3 ${PILL} ${saveClassName} ${back ? '' : 'site:col-span-2'}`}
      >
        Kontakt speichern
      </a>
      {back && (
        <>
          <FlipLink to="qr" className={flip}>
            <QrIcon />
            QR-Code
          </FlipLink>
          <FlipLink to="vorn" className={flip}>
            Umdrehen
          </FlipLink>
        </>
      )}
    </div>
  );
}
