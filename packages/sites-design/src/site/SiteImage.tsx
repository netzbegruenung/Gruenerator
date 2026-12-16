/** @jsxRuntime automatic @jsxImportSource react */
import { type SiteImageFocus } from '@gruenerator/contracts';

import { focusClass, type SiteImageSlot, siteImageAttrs } from '../model/images.js';

import { ImageCreditText, useImageCredit } from './ImageCredit.js';

// On the photo's lower edge, above a darkening overlay of the block (z-index), readable on any photo.
const CREDIT =
  'site:absolute site:right-0 site:bottom-0 site:z-[1] site:max-w-full site:truncate site:rounded-tl-[0.25rem] site:bg-[rgb(0_0_0/0.6)] site:px-2 site:py-0.5 site:text-[0.6875rem] site:leading-snug site:text-[#fff] site:[&_a]:text-[#fff] site:[&_a]:underline';

export function SiteImage({
  url,
  slot,
  field,
  focus = null,
  className = '',
  creditLinks = true,
}: {
  url: string;
  slot: SiteImageSlot;
  /** The editor's field path; absent for a picture the editor does not edit in place. */
  field?: string;
  focus?: SiteImageFocus | null | undefined;
  className?: string;
  /** False where the picture sits inside a link (a card): the credit is then plain text. */
  creditLinks?: boolean;
}) {
  const attrs = siteImageAttrs(url, slot);
  const owed = useImageCredit(url);
  if (!attrs) return null;
  const picture = (
    /* The <picture> wrapper keeps React from hoisting its own preload <link> into the body. */
    <picture className="site:contents">
      <img
        src={attrs.src}
        {...(attrs.srcSet ? { srcSet: attrs.srcSet, sizes: attrs.sizes } : {})}
        width={attrs.width}
        height={attrs.height}
        loading={attrs.loading}
        fetchPriority={attrs.fetchPriority}
        decoding="async"
        alt=""
        className={`site:block site:size-full site:object-cover ${focusClass(focus)}`.trim()}
      />
    </picture>
  );
  return (
    <div data-field={field} className={`site:overflow-hidden ${className}`}>
      {owed ? (
        <div className="site:relative site:size-full">
          {picture}
          <small className={CREDIT}>
            <ImageCreditText owed={owed} linked={creditLinks} />
          </small>
        </div>
      ) : (
        picture
      )}
    </div>
  );
}
