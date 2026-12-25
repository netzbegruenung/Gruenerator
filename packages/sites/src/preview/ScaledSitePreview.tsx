import { type PublicSitePost, type PublishedSiteSnapshot } from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import { useLayoutEffect, useRef, useState } from 'react';

import { SitePreviewFrame } from './SitePreviewFrame';

/** The page width a preview renders at before it is scaled down to its card. */
const VIEWPORT = 1200;

/**
 * The top of a page rendered at desktop width and scaled to fit a card of the given aspect.
 * Hidden from assistive tech: the card's label names what it shows.
 */
export function ScaledSitePreview({
  snapshot,
  latestPosts,
  aspectClassName,
}: {
  snapshot: PublishedSiteSnapshot;
  latestPosts?: readonly PublicSitePost[];
  /** A Tailwind aspect class, e.g. `aspect-[4/3]`. */
  aspectClassName: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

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
          style={{ width: VIEWPORT, transform: `scale(${width / VIEWPORT})` }}
          className="origin-top-left"
        >
          <SitePreviewFrame
            snapshot={snapshot}
            handle="vorschau"
            title=""
            className="block h-[1600px] w-full border-0"
            {...(latestPosts ? { latestPosts } : {})}
          />
        </div>
      )}
    </div>
  );
}
