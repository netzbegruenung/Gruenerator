import { canvasFormatIdSchema } from '@gruenerator/contracts';
import { DESIGN_FORMAT_OPTIONS, STUDIO_LIBRARY_FILTERS } from '@gruenerator/shared/studio';
import { type JSX } from 'react';
import { HiFilter, HiOutlineFilter } from 'react-icons/hi';
import { LuArrowDownUp, LuRatio } from 'react-icons/lu';

import {
  FilterMenuButton,
  GridSizeToggle,
  type GridSize,
} from '../../../components/common/Gallery/parts';
import { useCanSeeSites } from '../../../config/sitesGate';

import type { MediaLibraryFilters, MediaTypeFilter } from '../hooks/useMediaLibraryFilters';
import type { SortOrder } from '@gruenerator/shared/media-library';

/** The type filter of „Deine Inhalte": designs, then the office kinds, then media. Videos include the Reels. */
const STUDIO_FILTERS: { id: MediaTypeFilter; label: string }[] = [...STUDIO_LIBRARY_FILTERS];

/** With „Websites" after „Boards"; not in the shared list, which the app's library shows too. */
const FILTERS_WITH_SITES = STUDIO_FILTERS.flatMap((filter) =>
  filter.id === 'board' ? [filter, { id: 'site' as const, label: 'Websites' }] : [filter]
);

const ALL_FORMATS = 'all';

const FORMAT_OPTIONS: { id: string; label: string }[] = [
  { id: ALL_FORMATS, label: 'Alle Formate' },
  ...DESIGN_FORMAT_OPTIONS.map((option) => ({ id: option.format, label: option.label })),
];

const SORT_OPTIONS: { id: SortOrder; label: string }[] = [
  { id: 'newest', label: 'Neueste zuerst' },
  { id: 'oldest', label: 'Älteste zuerst' },
];

/** Label of a `?typ=` value; older links (reel, image) have no menu entry. */
function studioFilterLabel(type: MediaTypeFilter): string {
  return FILTERS_WITH_SITES.find((f) => f.id === type)?.label ?? type;
}

/** Filter, sort and tile size — the icon row beside „Deine Inhalte" (as on /vorlagen). */
export function MediaToolbar({
  filters,
  gridSize,
  onToggleGridSize,
}: {
  filters: MediaLibraryFilters;
  gridSize: GridSize;
  onToggleGridSize: () => void;
}): JSX.Element {
  const canSeeSites = useCanSeeSites();
  const typeFiltered = filters.type !== 'all';
  // 8 px apart on touch screens: the buttons' 44 px tap areas (#5928) meet, not overlap.
  return (
    <div className="flex items-center gap-1 pointer-coarse:gap-2">
      <FilterMenuButton
        label={typeFiltered ? `Filter: ${studioFilterLabel(filters.type)}` : 'Filter'}
        menuLabel="Anzeigen"
        value={filters.type}
        options={canSeeSites ? FILTERS_WITH_SITES : STUDIO_FILTERS}
        onChange={(value) => filters.setType(value as MediaTypeFilter)}
        active={typeFiltered}
        icon={
          typeFiltered ? (
            <HiFilter aria-hidden className="size-[18px]" />
          ) : (
            <HiOutlineFilter aria-hidden className="size-[18px]" />
          )
        }
      />
      {filters.type === 'design' && (
        <FilterMenuButton
          label={
            filters.format
              ? `Format: ${FORMAT_OPTIONS.find((o) => o.id === filters.format)?.label ?? filters.format}`
              : 'Format'
          }
          menuLabel="Format"
          value={filters.format ?? ALL_FORMATS}
          options={FORMAT_OPTIONS}
          onChange={(value) =>
            filters.setFormat(canvasFormatIdSchema.nullable().catch(null).parse(value))
          }
          active={filters.format !== null}
          icon={<LuRatio aria-hidden className="size-[18px]" />}
        />
      )}
      <FilterMenuButton
        label={filters.sort === 'oldest' ? 'Sortierung: Älteste zuerst' : 'Sortierung'}
        menuLabel="Sortieren"
        value={filters.sort}
        options={SORT_OPTIONS}
        onChange={(value) => filters.setSort(value as SortOrder)}
        active={filters.sort !== 'newest'}
        icon={<LuArrowDownUp aria-hidden className="size-[18px]" />}
      />
      <GridSizeToggle gridSize={gridSize} onToggle={onToggleGridSize} />
    </div>
  );
}
