import { type ConventionSpeechPublic, type SeatType } from '@gruenerator/contracts';
import {
  groupSpeechesByDay,
  seatTypeOfPlace,
  speechDisplayPlace,
  speechPersonName,
} from '@gruenerator/shared/utils';
import { Button, Popover, PopoverContent, PopoverTrigger, useAnnouncement } from '@gruenerator/ui';
import { useId, useMemo } from 'react';
import { HiAdjustmentsHorizontal, HiChevronDown, HiMagnifyingGlass } from 'react-icons/hi2';

import { FilterChip, GalleryCountRow } from '../../../components/common/Gallery/parts';
import { cn } from '../../../utils/cn';
import { applyFilters, type ParteitagFilters } from '../stats/aggregate';

export interface SpeechToolbarFilters {
  search: string;
  /** ISO day (`ConventionSpeechPublic.day`). */
  day: string | null;
  kv: string | null;
  seatType: SeatType | null;
}

export interface SpeechFilters extends Partial<SpeechToolbarFilters> {
  search: string;
  stats?: ParteitagFilters;
}

/** Platzart des angezeigten Platzes; ohne Platz die der Bewerbung. */
function displaySeatType(speech: ConventionSpeechPublic): SeatType {
  const place = speechDisplayPlace(speech);
  return place === null ? speech.seatType : seatTypeOfPlace(place);
}

export function filterSpeeches(
  speeches: ConventionSpeechPublic[],
  filters: SpeechFilters
): ConventionSpeechPublic[] {
  const q = filters.search.trim().toLowerCase();
  const base = filters.stats ? applyFilters(speeches, filters.stats) : speeches;
  return base
    .filter((s) => !q || `${speechPersonName(s)} ${s.kv}`.toLowerCase().includes(q))
    .filter((s) => !filters.day || s.day === filters.day)
    .filter((s) => !filters.kv || s.kv === filters.kv)
    .filter((s) => !filters.seatType || displaySeatType(s) === filters.seatType);
}

const selectClass =
  'h-11 w-full min-w-0 cursor-pointer appearance-none rounded-sm border-0 bg-input-bg py-sm pr-9 pl-sm text-sm text-input-text outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50';

function SelectField({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-foreground-muted">
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={selectClass}
        >
          {children}
        </select>
        <HiChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-foreground-muted"
        />
      </div>
    </div>
  );
}

interface SpeechFilterBarProps {
  speeches: ConventionSpeechPublic[];
  value: SpeechToolbarFilters;
  onChange: (next: SpeechToolbarFilters) => void;
  stats: ParteitagFilters;
  onResetStats: () => void;
}

export function SpeechFilterBar({
  speeches,
  value,
  onChange,
  stats,
  onResetStats,
}: SpeechFilterBarProps) {
  const searchId = useId();
  const days = useMemo(
    () =>
      [...new Map(speeches.map((s) => [s.day, s.dayLabel])).entries()].sort((a, b) =>
        a[0].localeCompare(b[0])
      ),
    [speeches]
  );
  const kvs = useMemo(
    () => [...new Set(speeches.map((s) => s.kv))].sort((a, b) => a.localeCompare(b, 'de')),
    [speeches]
  );
  const statsActive = Object.values(stats).some((v) => v !== null);
  const count = useMemo(
    () => filterSpeeches(speeches, { ...value, stats }).length,
    [speeches, value, stats]
  );
  useAnnouncement(count === 1 ? '1 Rede' : `${count} Reden`, 'polite');
  const moreActive = (value.kv ? 1 : 0) + (value.seatType ? 1 : 0);
  const toolbarActive = value.search !== '' || value.day || moreActive > 0;
  const set = (patch: Partial<SpeechToolbarFilters>) => onChange({ ...value, ...patch });

  return (
    <div className="flex flex-col gap-sm">
      <div
        role="search"
        className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-sm bg-background px-1 py-sm"
      >
        <div className="relative min-w-0 flex-[1_1_14rem]">
          <label htmlFor={searchId} className="sr-only">
            Reden durchsuchen
          </label>
          <HiMagnifyingGlass
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-foreground-muted"
          />
          <input
            id={searchId}
            type="search"
            placeholder="Name oder Kreisverband"
            value={value.search}
            onChange={(e) => set({ search: e.target.value })}
            className="h-11 w-full min-w-0 rounded-sm border-0 bg-input-bg pr-sm pl-9 text-sm text-input-text outline-none placeholder:text-foreground-muted focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
        </div>
        <div className="flex min-w-0 items-center gap-sm max-[480px]:w-full">
          <div
            role="group"
            aria-label="Tag"
            className="flex h-11 min-w-0 flex-1 items-center gap-0.5 rounded-sm bg-input-bg p-1"
          >
            {[[null, 'Alle'] as const, ...days.map(([d, l]) => [d, l] as const)].map(
              ([day, label]) => (
                <button
                  key={day ?? 'all'}
                  type="button"
                  aria-pressed={value.day === day}
                  onClick={() => set({ day })}
                  className={cn(
                    'h-full flex-1 cursor-pointer rounded-xs border-0 px-3 text-sm max-[480px]:px-1.5 font-medium whitespace-nowrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                    value.day === day
                      ? 'bg-background text-foreground shadow-sm'
                      : 'bg-transparent text-foreground-muted hover:text-foreground'
                  )}
                >
                  {day === null ? (
                    <>
                      <span aria-hidden="true">{label}</span>
                      <span className="sr-only">Alle Tage</span>
                    </>
                  ) : (
                    label
                  )}
                </button>
              )
            )}
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="brand-outline"
                size="brand-sm"
                className="h-11 shrink-0 max-[480px]:px-3"
              >
                <HiAdjustmentsHorizontal aria-hidden="true" />
                <span className="max-[480px]:sr-only">Filter</span>
                {moreActive > 0 ? (
                  <span className="rounded-full bg-primary-600 px-1.5 text-xs leading-5 text-white tabular-nums">
                    <span className="sr-only">, aktiv: </span>
                    {moreActive}
                  </span>
                ) : null}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="flex w-72 flex-col gap-sm">
              <SelectField
                label="Kreisverband"
                value={value.kv ?? ''}
                onChange={(kv) => set({ kv: kv || null })}
              >
                <option value="">Alle Kreisverbände</option>
                {kvs.map((kv) => (
                  <option key={kv} value={kv}>
                    {kv}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label="Platzart"
                value={value.seatType ?? ''}
                onChange={(seatType) => set({ seatType: (seatType || null) as SeatType | null })}
              >
                <option value="">Alle Platzarten</option>
                <option value="frauenplatz">Frauenplatz</option>
                <option value="offen">Offener Platz</option>
              </SelectField>
            </PopoverContent>
          </Popover>
        </div>
      </div>
      <GalleryCountRow
        count={<span>{count === 1 ? '1 Rede' : `${count} Reden`}</span>}
        onReset={
          toolbarActive || statsActive
            ? () => {
                onChange({ search: '', day: null, kv: null, seatType: null });
                if (statsActive) onResetStats();
              }
            : undefined
        }
      >
        {value.kv ? <FilterChip label={value.kv} onRemove={() => set({ kv: null })} /> : null}
        {value.seatType ? (
          <FilterChip
            label={value.seatType === 'frauenplatz' ? 'Frauenplatz' : 'Offener Platz'}
            onRemove={() => set({ seatType: null })}
          />
        ) : null}
        {statsActive ? (
          <FilterChip label="Filter aus der Statistik" onRemove={onResetStats} />
        ) : null}
      </GalleryCountRow>
    </div>
  );
}

function SpeechTile({
  speech,
  onSelect,
}: {
  speech: ConventionSpeechPublic;
  onSelect: (speech: ConventionSpeechPublic) => void;
}) {
  const place = speechDisplayPlace(speech);
  const name = speechPersonName(speech);
  return (
    <button
      type="button"
      onClick={() => onSelect(speech)}
      className="group flex w-full cursor-pointer flex-col gap-1.5 rounded-md border-0 bg-transparent p-0 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <span className="relative block aspect-[4/5] w-full overflow-hidden rounded-md bg-background-alt">
        <img
          src={speech.posterUrl}
          alt=""
          loading="lazy"
          className="size-full object-cover object-[50%_8%] transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
        />
        {place !== null ? (
          <span className="absolute top-2 left-2 flex min-w-8 items-baseline justify-center rounded-md bg-[#0f1210]/70 px-1.5 py-0.5 text-white backdrop-blur-sm">
            <span className="sr-only">Platz</span>{' '}
            <span className="text-base leading-tight font-bold tabular-nums">{place}</span>
            <span className="sr-only">,</span>{' '}
          </span>
        ) : null}
      </span>
      <span className="flex min-w-0 flex-col px-0.5">
        <span className="text-sm leading-snug font-semibold text-foreground group-hover:underline group-hover:underline-offset-2">
          {name}
        </span>
        <span className="sr-only">,</span>{' '}
        <span className="truncate text-xs text-foreground-muted">{speech.kv}</span>
      </span>
    </button>
  );
}

function placeRange(first: number | null, last: number | null): string | null {
  if (first === null || last === null) return null;
  return first === last ? `Platz ${first}` : `Plätze ${first} bis ${last}`;
}

interface SpeechGridProps {
  speeches: ConventionSpeechPublic[];
  filters: SpeechFilters;
  onSelect: (speech: ConventionSpeechPublic) => void;
}

export function SpeechGrid({ speeches, filters, onSelect }: SpeechGridProps) {
  const groups = useMemo(
    () => groupSpeechesByDay(filterSpeeches([...speeches], filters)),
    [speeches, filters]
  );

  if (groups.length === 0) {
    return <p className="m-0 text-sm text-foreground-muted">Keine Reden gefunden.</p>;
  }

  return (
    <div className="flex flex-col gap-lg">
      {groups.map((group) => {
        const range = placeRange(group.firstPlace, group.lastPlace);
        const headingId = `parteitag-tag-${group.day}`;
        return (
          <section key={group.day} aria-labelledby={headingId} className="flex flex-col gap-sm">
            <div className="flex flex-wrap items-baseline gap-x-sm gap-y-0.5 border-b border-grey-200 pb-1.5 dark:border-grey-700">
              <h2 id={headingId} className="m-0 text-lg font-bold text-foreground-heading">
                {group.dayLabel}
              </h2>
              <p className="m-0 text-sm text-foreground-muted tabular-nums">
                {range ? `${range}, ` : ''}
                {group.speeches.length === 1 ? '1 Rede' : `${group.speeches.length} Reden`}
              </p>
            </div>
            <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-sm gap-y-md p-0 max-[480px]:grid-cols-2">
              {group.speeches.map((speech) => (
                <li key={speech.id} className="flex">
                  <SpeechTile speech={speech} onSelect={onSelect} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
