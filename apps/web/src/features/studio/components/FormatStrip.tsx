import {
  studioFormatHref,
  type StudioFormat,
  type StudioFormatAction,
} from '@gruenerator/shared/studio';
import { type JSX } from 'react';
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
}: {
  format: StudioFormat;
  locale: 'de-DE' | 'de-AT';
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
      <span className="text-sm leading-tight text-balance text-foreground">{format.title}</span>
    </>
  );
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

  return (
    <nav aria-label="Neu erstellen">
      <ul className="mx-auto my-0 flex w-fit max-w-full list-none gap-3 overflow-x-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {visibleStudioFormats(canSeeAdminTools).map((format) => {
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
    </nav>
  );
}
