import { type JSX } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { useBoardsTyped } from '../../../hooks/useBoardsTyped';
import { studioFormatHref, visibleStudioFormats, type StudioFormat } from '../studioFormats';

import { FORMAT_THUMBS } from './formatThumbs';

import { cn } from '@/utils/cn';

const TILE = cn(
  'flex w-36 shrink-0 cursor-pointer flex-col gap-2 rounded-xl border border-border bg-background p-2 pb-3 text-left',
  'transition-colors hover:border-primary-500 hover:bg-background-alt',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600'
);

/** A tinted stage with the example design in the format's real proportions. */
function TileBody({ format }: { format: StudioFormat }): JSX.Element {
  const [width, height] = format.ratio;
  return (
    <>
      <span
        aria-hidden
        className="flex h-24 items-center justify-center rounded-lg bg-primary-50 p-2 dark:bg-grey-800"
      >
        <span
          style={{ aspectRatio: `${width} / ${height}` }}
          className={cn(
            'max-h-full max-w-full overflow-hidden rounded-sm shadow-sm',
            width > height ? 'w-full' : 'h-full'
          )}
        >
          {FORMAT_THUMBS[format.id]}
        </span>
      </span>
      <span className="flex flex-col">
        <span className="truncate text-sm font-semibold text-foreground-heading">
          {format.title}
        </span>
        <span className="truncate text-xs text-grey-600 dark:text-grey-400">{format.detail}</span>
      </span>
    </>
  );
}

/** „Neu erstellen": every format the Studio starts a design in, one tile each. */
export function FormatStrip(): JSX.Element {
  const navigate = useNavigate();
  const { createBoard } = useBoardsTyped({ enabled: false });

  const createWhiteboard = () =>
    createBoard.mutate(
      { title: 'Neues Whiteboard', boardType: 'whiteboard' },
      { onSuccess: (board) => void navigate(`/boards/${board.id}`) }
    );

  return (
    <nav aria-label="Neu erstellen">
      <ul className="-mx-1 m-0 flex list-none gap-3 overflow-x-auto px-1 py-1">
        {visibleStudioFormats().map((format) => {
          const href = studioFormatHref(format);
          return (
            <li key={format.id} className="flex">
              {href ? (
                <Link to={href} className={TILE}>
                  <TileBody format={format} />
                </Link>
              ) : (
                <button
                  type="button"
                  className={TILE}
                  onClick={createWhiteboard}
                  disabled={createBoard.isPending}
                >
                  <TileBody format={format} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
