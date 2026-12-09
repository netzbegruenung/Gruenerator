import { canvasFormatIdSchema } from '@gruenerator/contracts';
import { STUDIO_FORMATS } from '@gruenerator/shared/studio';
import { type JSX } from 'react';
import { HiFilter, HiOutlineFilter } from 'react-icons/hi';
import { LuArrowDownUp, LuRatio } from 'react-icons/lu';

import {
  FilterMenuButton,
  GridSizeToggle,
  type GridSize,
} from '../../../components/common/Gallery/parts';

import type { MediaLibraryFilters, MediaTypeFilter } from '../hooks/useMediaLibraryFilters';
import type { SortOrder } from '@gruenerator/shared/media-library';

/** The type filter of „Deine Inhalte". Videos include the Reels. */
export const STUDIO_FILTERS: { id: MediaTypeFilter; label: string }[] = [
  { id: 'all', label: 'Alle' },
  { id: 'design', label: 'Designs' },
  { id: 'video', label: 'Videos' },
  { id: 'sharepic', label: 'Sharepics' },
  { id: 'ki', label: 'KI-Bilder' },
  { id: 'upload', label: 'Uploads' },
  { id: 'audio', label: 'Audio' },
];

const ALL_FORMATS = 'all';

/** The formats a design can be narrowed to: the canvas tiles of the format strip. */
const FORMAT_OPTIONS: { id: string; label: string }[] = [
  { id: ALL_FORMATS, label: 'Alle Formate' },
  ...STUDIO_FORMATS.flatMap((format) =>
    format.target.kind === 'canvas'
      ? [{ id: format.target.format, label: `${format.title} · ${format.detail}` }]
      : []
  ),
];

const SORT_OPTIONS: { id: SortOrder; label: string }[] = [
  { id: 'newest', label: 'Neueste zuerst' },
  { id: 'oldest', label: 'Älteste zuerst' },
];

/** Label of a `?typ=` value; older links (reel, image) have no menu entry. */
function studioFilterLabel(type: MediaTypeFilter): string {
  return STUDIO_FILTERS.find((f) => f.id === type)?.label ?? type;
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
  const typeFiltered = filters.type !== 'all';
  // 8 px apart on touch screens: the buttons' 44 px tap areas (#5928) meet, not overlap.
  return (
    <div className="flex items-center gap-1 pointer-coarse:gap-2">
      <FilterMenuButton
        label={typeFiltered ? `Filter: ${studioFilterLabel(filters.type)}` : 'Filter'}
        menuLabel="Anzeigen"
        value={filters.type}
        options={STUDIO_FILTERS}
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
