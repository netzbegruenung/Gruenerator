import { Button, Input, Skeleton, useAnnouncement } from '@gruenerator/ui';
import { useState } from 'react';
import { HiMagnifyingGlass } from 'react-icons/hi2';

import { getContractsClient } from '../../api/index.js';
import {
  useUnsplashSearch,
  type UnsplashSearchFn,
} from '../../image-studio/hooks/useUnsplashSearch.js';
import { UnsplashLimitError } from '../../image-studio/image-source-service.js';

import type { StockImage, UnsplashSearchResult } from '../../image-studio/image-source-types.js';

const searchUnsplash: UnsplashSearchFn = async (query, page, perPage) => {
  const res = await getContractsClient().unsplash.searchPhotos({
    query: { query, page: String(page), per_page: String(perPage) },
  });
  // Boundary cast: the proxy passes Unsplash's search answer through (`z.unknown()`).
  if (res.status === 200) return res.body as UnsplashSearchResult;
  if (res.status === 429) throw new UnsplashLimitError(res.body.retryAfter);
  throw new Error('Die Unsplash-Suche ist fehlgeschlagen.');
};

const thumbOf = (image: StockImage): string =>
  typeof image['thumb_url'] === 'string' ? image['thumb_url'] : (image.url ?? '');

const timeFormat = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });

export interface UnsplashPickerGridProps {
  onPick: (image: StockImage) => void;
  /** The photo being taken over (its filename): shown as busy, the grid waits. */
  busy?: string | null;
}

/**
 * Search Unsplash and pick a photo — the Unsplash tab of an image picker. Searching is explicit
 * (Enter or „Suchen“): the hourly quota is shared by everyone. Each result names its photographer,
 * as Unsplash asks.
 */
export function UnsplashPickerGrid({ onPick, busy = null }: UnsplashPickerGridProps) {
  const search = useUnsplashSearch(searchUnsplash);
  const [query, setQuery] = useState('');
  const { searchResults: results, isLoadingSearch: loading } = search;
  const status = search.limit
    ? `Das Unsplash-Kontingent ist für diese Stunde aufgebraucht. Wieder ab ${timeFormat.format(search.limit.retryAt)} Uhr.`
    : (search.searchError ?? '');
  useAnnouncement(status, 'assertive');

  return (
    <div className="flex flex-col gap-md">
      <form
        role="search"
        className="flex flex-wrap items-center gap-sm"
        onSubmit={(event) => {
          event.preventDefault();
          void search.searchUnsplash(query);
        }}
      >
        <div className="relative min-w-[12rem] flex-1">
          <HiMagnifyingGlass
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-grey-500"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Fotos auf Unsplash suchen …"
            aria-label="Fotos auf Unsplash suchen"
            className="pl-9"
          />
        </div>
        <Button
          type="submit"
          variant="outline"
          disabled={!query.trim() || loading || !!search.limit}
        >
          Suchen
        </Button>
      </form>

      {status && <p className="m-0 text-sm text-error">{status}</p>}

      {loading && results.length === 0 ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} aria-hidden className="aspect-[4/3] rounded-lg bg-background-alt" />
          ))}
        </div>
      ) : results.length === 0 ? (
        <div className="py-10 text-center">
          {search.lastQuery ? (
            <p className="m-0 font-semibold text-foreground-heading">Keine Fotos gefunden</p>
          ) : (
            <p className="m-0 text-sm text-foreground-muted">
              Fotos von Unsplash sind frei nutzbar. Auf der Website steht der Name der Fotograf*in
              direkt am Bild.
            </p>
          )}
        </div>
      ) : (
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3 p-0">
          {results.map((image) => {
            const photographer = image.attribution?.photographer ?? 'Unsplash';
            const isBusy = busy === image.filename;
            return (
              <li key={image.filename}>
                <button
                  type="button"
                  onClick={() => onPick(image)}
                  disabled={busy !== null}
                  aria-busy={isBusy}
                  aria-label={`${image.alt_text ?? 'Foto'}, von ${photographer}`}
                  className="group relative block aspect-[4/3] w-full cursor-pointer overflow-hidden rounded-lg border-2 border-transparent bg-background-alt p-0 transition-colors duration-150 hover:border-grey-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 disabled:cursor-wait dark:hover:border-grey-600"
                >
                  <img
                    src={thumbOf(image)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="size-full object-cover"
                  />
                  <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/60 to-transparent px-2 py-1.5 text-left text-[11px] text-white">
                    {isBusy ? 'Wird übernommen …' : photographer}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {results.length > 0 && results.length < search.totalResults && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="self-center"
          onClick={() => void search.loadMoreResults()}
          disabled={loading}
        >
          {loading ? 'Lädt …' : 'Mehr laden'}
        </Button>
      )}
    </div>
  );
}
