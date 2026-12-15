import {
  studioFormatHref,
  type StudioFormat,
  type StudioFormatAction,
} from '@gruenerator/shared/studio';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { PiCaretLeft, PiCaretRight } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { useCanSeeAdminTools } from '../../../config/adminToolsGate';
import { useAuthStore } from '../../../stores/authStore';
import { visibleStudioFormats } from '../studioFormats';

import { FormatThumb } from './formatThumbs';

import { cn } from '@/utils/cn';

const TILE = cn(
  'group flex w-32 shrink-0 cursor-pointer flex-col items-center gap-2 rounded-lg border-0 bg-transparent p-1 text-center',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600'
);

/** The example design in the format's real proportions, its name underneath. */
function TileBody({
  format,
  locale,
  title = format.title,
}: {
  format: StudioFormat;
  locale: 'de-DE' | 'de-AT';
  title?: string;
}): JSX.Element {
  const [width, height] = format.ratio;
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
          <FormatThumb format={format.id} locale={locale} />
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

/**
 * „Neu erstellen": every format the Workplace starts something in, one tile
 * each. Tiles with a page link there; the others hand their action to the page.
 */
export function FormatStrip({
  onAction,
  busy = null,
}: {
  onAction: (action: StudioFormatAction) => void;
  /** The action still running (a PDF on its way up); its tile waits. */
  busy?: StudioFormatAction | null;
}): JSX.Element {
  const locale = useAuthStore((state) => state.locale) === 'de-AT' ? 'de-AT' : 'de-DE';
  const canSeeAdminTools = useCanSeeAdminTools();
  const { ref: stripRef, edges, page } = useScrollEdges();
  const formats = visibleStudioFormats(canSeeAdminTools);
  const videoFormats = formats.flatMap((format) =>
    format.target.kind === 'path' && (format.id === 'reel' || format.id === 'untertitel')
      ? [{ format, path: format.target.path }]
      : []
  );
  const videoPreview = videoFormats[0]?.format;
  const otherFormats = formats.filter(
    (format) => !videoFormats.some((video) => video.format.id === format.id)
  );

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
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className={TILE}>
                  <TileBody format={videoPreview} locale={locale} title="Video" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {videoFormats.map(({ format, path }) => (
                  <DropdownMenuItem key={format.id} asChild>
                    <Link to={path}>{format.title}</Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        )}
        {otherFormats.map((format) => {
          const href = studioFormatHref(format);
          const action = format.target.kind === 'action' ? format.target.action : null;
          return (
            <li key={format.id} className="flex">
              {action === null ? (
                // Every tile without an action has a page (studioFormatHref).
                <Link to={href ?? ''} className={TILE}>
                  <TileBody format={format} locale={locale} />
                </Link>
              ) : (
                <button
                  type="button"
                  className={TILE}
                  onClick={() => onAction(action)}
                  disabled={busy === action}
                  aria-busy={busy === action || undefined}
                >
                  <TileBody format={format} locale={locale} />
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
