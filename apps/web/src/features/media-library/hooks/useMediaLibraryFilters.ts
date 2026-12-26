import {
  canvasFormatIdSchema,
  mediathekFilterSchema,
  type CanvasFormatId,
  type MediathekFilter,
} from '@gruenerator/contracts';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useCanSeeSites } from '../../../config/sitesGate';

import type { SortOrder } from '@gruenerator/shared/media-library';

export type MediaTypeFilter = MediathekFilter;

const SEARCH_DEBOUNCE_MS = 400;

export interface MediaLibraryFilters {
  type: MediaTypeFilter;
  sort: SortOrder;
  /** One design format (`?format=`); only read while the type is „Designs". */
  format: CanvasFormatId | null;
  /** What is typed right now — drives the search field and the chip. */
  searchInput: string;
  /** {@link searchInput} after the debounce — drives the query. */
  search: string;
  setType: (type: MediaTypeFilter) => void;
  setSort: (sort: SortOrder) => void;
  setFormat: (format: CanvasFormatId | null) => void;
  setSearchInput: (value: string) => void;
  /** Searches for what is typed at once, without waiting for the debounce. */
  submitSearch: () => void;
  reset: () => void;
  /** Anything narrower than „all media, newest first". */
  isFiltered: boolean;
}

/**
 * Type, sort and search of the Mediathek. Type and sort live in the address
 * (`?typ=`, `?sort=`) so a filtered view can be linked and survives reload;
 * the search is typed state with a debounce.
 */
export function useMediaLibraryFilters(): MediaLibraryFilters {
  const [params, setParams] = useSearchParams();
  const canSeeSites = useCanSeeSites();
  const requested = mediathekFilterSchema.catch('all').parse(params.get('typ'));
  const type = requested === 'site' && !canSeeSites ? 'all' : requested;
  const sort: SortOrder = params.get('sort') === 'oldest' ? 'oldest' : 'newest';
  const format =
    type === 'design'
      ? canvasFormatIdSchema.nullable().catch(null).parse(params.get('format'))
      : null;

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const submitSearch = useCallback(() => setSearch(searchInput.trim()), [searchInput]);

  const setParam = useCallback(
    (key: string, value: string | null) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (value === null) next.delete(key);
          else next.set(key, value);
          return next;
        },
        { replace: true }
      ),
    [setParams]
  );

  const setType = useCallback(
    (value: MediaTypeFilter) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (value === 'all') next.delete('typ');
          else next.set('typ', value);
          if (value !== 'design') next.delete('format');
          return next;
        },
        { replace: true }
      ),
    [setParams]
  );
  const setFormat = useCallback(
    (value: CanvasFormatId | null) => setParam('format', value),
    [setParam]
  );
  const setSort = useCallback(
    (value: SortOrder) => setParam('sort', value === 'newest' ? null : value),
    [setParam]
  );
  const reset = useCallback(() => {
    setSearchInput('');
    setSearch('');
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('typ');
        next.delete('sort');
        next.delete('format');
        return next;
      },
      { replace: true }
    );
  }, [setParams]);

  return {
    type,
    sort,
    format,
    searchInput,
    search,
    setType,
    setSort,
    setFormat,
    setSearchInput,
    submitSearch,
    reset,
    isFiltered: type !== 'all' || sort !== 'newest' || searchInput.trim() !== '',
  };
}
