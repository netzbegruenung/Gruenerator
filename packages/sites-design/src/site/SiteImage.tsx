/** @jsxRuntime automatic @jsxImportSource react */
import { type SiteImageFocus } from '@gruenerator/contracts';

import { focusClass, type SiteImageSlot, siteImageAttrs } from '../model/images.js';

export function SiteImage({
  url,
  slot,
  field,
  focus = null,
  className = '',
}: {
  url: string;
  slot: SiteImageSlot;
  /** The editor's field path; absent for a picture the editor does not edit in place. */
  field?: string;
  focus?: SiteImageFocus | null | undefined;
  className?: string;
}) {
  const attrs = siteImageAttrs(url, slot);
  if (!attrs) return null;
  return (
    <div data-field={field} className={`site:overflow-hidden ${className}`}>
      {/* The <picture> wrapper keeps React from hoisting its own preload <link> into the body. */}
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
    </div>
  );
}
