import { type WorkplaceTile } from '@gruenerator/contracts';
import {
  knownStudioFormat,
  studioFormatHref,
  type StudioFormat,
  type StudioFormatAction,
} from '@gruenerator/shared/studio';
import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { PiCaretLeft, PiCaretRight } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { useAuthStore } from '../../../stores/authStore';

import { FormatThumb } from './formatThumbs';

import { cn } from '@/utils/cn';

const TILE = cn(
  'group flex w-32 shrink-0 cursor-pointer flex-col items-center gap-2 rounded-lg border-0 bg-transparent p-1 text-center',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600'
);

/**
 * The example design in the format's real proportions, its name underneath. A
 * tile this build does not know yet (the server sent it) gets a blank sheet.
 */
function TileBody({
  tile,
  format,
  locale,
  title = tile.title,
}: {
  tile: Pick<WorkplaceTile, 'title' | 'ratio'>;
  format: StudioFormat | null;
  locale: 'de-DE' | 'de-AT';
  title?: string;
}): JSX.Element {
  const [width, height] = tile.ratio;
  return (
    <>
      <span aria-hidden className="flex size-24 items-center justify-center">
        <span
          style={{ aspectRatio: `${width} / ${height}` }}
          className={cn(
            'max-h-full max-w-full overflow-hidden rounded-md shadow-sm ring-1 ring-black/5',
            'transition-transform group-hover:-translate-y-0.5 motion-reduce:transition-none',
            width > height ? 'w-full' : 'h-full'
          )}
        >
          {format ? (
            <FormatThumb format={format.id} locale={locale} />
          ) : (
            <span className="block size-full bg-grey-100 dark:bg-grey-800" />
          )}
        </span>
      </span>
      <span className="text-sm leading-tight text-balance text-foreground">{title}</span>
    </>
  );
}

const ARROW = cn(
  'absolute top-[52px] z-10 hidden size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full',
  'border border-grey-200 bg-background text-foreground shadow-md hover:bg-grey-50',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600',
  'dark:border-grey-700 dark:hover:bg-grey-800 [@media(hover:hover)]:flex'
);

/**
 * Which ends of the strip hide tiles. A row wider than the page has no visible
 * scrollbar, so a mouse can only reach the hidden tiles through these arrows;
 * touch swipes and the keyboard tabs through.
 */
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function useScrollEdges() {
  const ref = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setEdges({
      start: el.scrollLeft > 1,
      end: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
    });
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', measure);
    };
  }, [measure]);
  const page = (direction: 1 | -1) => {
    const el = ref.current;
    if (el)
      el.scrollBy({
        left: direction * el.clientWidth * 0.8,
        behavior: reducedMotion() ? 'auto' : 'smooth',
      });
  };
  return { ref, edges, page };
}

const isVideoTile = (tile: WorkplaceTile) => tile.id === 'reel' || tile.id === 'untertitel';

/**
 * „Neu erstellen": every format the Workplace starts something in, one tile
 * each, as `GET /api/workplace` lists them. Tiles with a page link there; the
 * others hand their action to the page. A tile this build does not know links
 * to the page the server names.
 */
export function FormatStrip({
  tiles,
  onAction,
  busy = null,
}: {
  tiles: WorkplaceTile[];
  onAction: (action: StudioFormatAction) => void;
  /** The action still running (a PDF on its way up); its tile waits. */
  busy?: StudioFormatAction | null;
}): JSX.Element {
  const locale = useAuthStore((state) => state.locale) === 'de-AT' ? 'de-AT' : 'de-DE';
  const { ref: stripRef, edges, page } = useScrollEdges();
  const videoPreview = tiles.find(isVideoTile);
  const otherTiles = tiles.filter((tile) => !isVideoTile(tile));

  return (
    <nav aria-label="Neu erstellen" className="relative">
      {edges.start && (
        <button
          type="button"
          aria-label="Vorherige Formate"
          className={cn(ARROW, '-left-2')}
          onClick={() => page(-1)}
        >
          <PiCaretLeft aria-hidden className="size-4" />
        </button>
      )}
      <ul
        ref={stripRef}
        className="mx-auto my-0 flex w-fit max-w-full list-none gap-3 overflow-x-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {videoPreview && (
          <li className="flex">
            <Link to="/video" className={TILE}>
              <TileBody
                tile={videoPreview}
                format={knownStudioFormat(videoPreview.id)}
                locale={locale}
                title="Video"
              />
            </Link>
          </li>
        )}
        {otherTiles.map((tile) => {
          const format = knownStudioFormat(tile.id);
          const action = format?.target.kind === 'action' ? format.target.action : null;
          const href = format ? studioFormatHref(format) : tile.href;
          if (action === null && href === null) return null;
          return (
            <li key={tile.id} className="flex">
              {action === null ? (
                <Link to={href ?? ''} className={TILE}>
                  <TileBody tile={tile} format={format} locale={locale} />
                </Link>
              ) : (
                <button
                  type="button"
                  className={TILE}
                  onClick={() => onAction(action)}
                  disabled={busy === action}
                  aria-busy={busy === action || undefined}
                >
                  <TileBody tile={tile} format={format} locale={locale} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {edges.end && (
        <button
          type="button"
          aria-label="Weitere Formate"
          className={cn(ARROW, '-right-2')}
          onClick={() => page(1)}
        >
          <PiCaretRight aria-hidden className="size-4" />
        </button>
      )}
    </nav>
  );
}
