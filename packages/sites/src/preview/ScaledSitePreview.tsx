import { type PublicSitePost, type PublishedSiteSnapshot } from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import { SitePreviewFrame } from './SitePreviewFrame';

/** What a preview renders at before it is scaled down to its card: the width decides the layout. */
const VIEWPORT = { width: 1200, height: 1600 };

/**
 * The top of a page rendered at desktop width (or a `viewport`) and scaled to fit a card of the given aspect.
 * Hidden from assistive tech: the card's label names what it shows.
 */
export function ScaledSitePreview({
  snapshot,
  latestPosts,
  aspectClassName,
  viewport = VIEWPORT,
  turned = false,
}: {
  snapshot: PublishedSiteSnapshot;
  latestPosts?: readonly PublicSitePost[];
  /** A Tailwind aspect class, e.g. `aspect-[4/3]`. */
  aspectClassName: string;
  viewport?: { width: number; height: number };
  /** Shows the other side of a business card, its QR code. */
  turned?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  // Not by its address: following an anchor in the frame scrolls the page around it, too.
  const turn = useCallback((doc: Document | null) => {
    doc?.getElementById('qr')?.setAttribute('data-open', '');
  }, []);

  useLayoutEffect(() => {
    const element = box.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const resize = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    resize.observe(element);
    return () => resize.disconnect();
  }, []);

  return (
    <div
      ref={box}
      aria-hidden="true"
      inert
      className={cn(
        'pointer-events-none relative w-full overflow-hidden rounded-sm bg-white',
        aspectClassName
      )}
    >
      {width > 0 && (
        <div
          style={{ ...viewport, transform: `scale(${width / viewport.width})` }}
          className="origin-top-left"
        >
          <SitePreviewFrame
            snapshot={snapshot}
            handle="vorschau"
            title=""
            className="block size-full border-0"
            {...(latestPosts ? { latestPosts } : {})}
            {...(turned ? { onFrameDocument: turn } : {})}
          />
        </div>
      )}
    </div>
  );
}
