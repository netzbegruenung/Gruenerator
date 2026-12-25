/**
 * Recency helpers for date-aware ranking and source-date display.
 *
 * Content quality stays decisive — recency is one mild factor that only applies
 * when a source carries a genuine date. Pure functions (the caller passes `now`)
 * so they are deterministic and unit-testable, mirroring TemporalAnalyzer.ts.
 */

/** Mild defaults (see plan): a year half-life, small additive boost. */
export const DEFAULT_HALF_LIFE_DAYS = 365;
export const DEFAULT_MAX_BOOST = 0.06;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface RecencyBoostOptions {
  halfLifeDays?: number | undefined;
  maxBoost?: number | undefined;
}

/**
 * Source-shaped input for {@link resolveSourceDate}. Matches the fields carried
 * on SearchResultInput / ExpandedChunkResult.
 */
export interface DateResolvable {
  published_at?: string | null | undefined;
  created_at?: string | undefined;
  date?: string | null | undefined;
  metadata?: Record<string, unknown> | null | undefined;
}

export interface ResolveDateOptions {
  /**
   * Allow falling back to `created_at` as a genuine date. True only for the
   * user `documents` collection (created_at = upload time). False for system
   * collections, whose created_at is index time — not a real publication date,
   * so timeless docs (Grundsatzprogramme) stay neutral.
   */
  allowCreatedAt?: boolean | undefined;
}

/**
 * Resolve the best *real* date for a source, or null when none exists.
 * Precedence: explicit `date` → `published_at` → metadata published/date →
 * (optionally) `created_at`.
 */
export function resolveSourceDate(
  input: DateResolvable,
  options: ResolveDateOptions = {}
): string | null {
  if (input.date) return input.date;
  if (input.published_at) return input.published_at;

  const meta = input.metadata;
  if (meta) {
    const metaPublished = meta.published_at;
    if (typeof metaPublished === 'string' && metaPublished) return metaPublished;
    const metaDate = meta.date;
    if (typeof metaDate === 'string' && metaDate) return metaDate;
  }

  if (options.allowCreatedAt && input.created_at) return input.created_at;

  return null;
}

/**
 * Mild recency boost in [0, maxBoost], added to a 0–1 similarity score.
 * Exponential decay by age: `maxBoost * 0.5 ** (ageDays / halfLifeDays)`.
 * Returns 0 for null / unparseable / future dates (never penalizes).
 */
export function recencyBoost(
  dateIso: string | null | undefined,
  now: Date,
  options: RecencyBoostOptions = {}
): number {
  if (!dateIso) return 0;

  const halfLifeDays = options.halfLifeDays ?? DEFAULT_HALF_LIFE_DAYS;
  const maxBoost = options.maxBoost ?? DEFAULT_MAX_BOOST;

  const parsed = Date.parse(dateIso);
  if (Number.isNaN(parsed)) return 0;

  const ageDays = (now.getTime() - parsed) / MS_PER_DAY;
  if (ageDays <= 0) return maxBoost; // today or (clock-skew) future → freshest

  const boost = maxBoost * Math.pow(0.5, ageDays / halfLifeDays);
  return Math.max(0, Math.min(maxBoost, boost));
}

/**
 * How much of a stored `published_at` was actually found. The Landesverband
 * scraper writes a year-only date as `YYYY-06-15` with `date_precision: 'year'`
 * (month and day are invented), so a reader that prints the month turns a
 * guess into a fact the model repeats — "im Juni 2022" for a text from March
 * (#5568). Absent on every collection that never writes the field.
 */
export type SourceDatePrecision = 'day' | 'month' | 'year';

/** The stored `date_precision` payload value, or null for anything else. */
export function parseDatePrecision(value: unknown): SourceDatePrecision | null {
  return value === 'day' || value === 'month' || value === 'year' ? value : null;
}

/**
 * An ISO date cut to what is actually known: `2022` for a year-only source,
 * `2022-03` for a month, the full day otherwise. Still sorts as text, and
 * never hands a client the invented `-06-15` (#5568).
 */
export function isoDateAtPrecision(
  dateIso: string | null | undefined,
  precision: SourceDatePrecision | null | undefined
): string | null {
  const day = dateIso?.slice(0, 10);
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  if (precision === 'year') return day.slice(0, 4);
  if (precision === 'month') return day.slice(0, 7);
  return day;
}

/**
 * Format an ISO date for German prompts/UI (e.g. "März 2024", or "2022" when
 * only the year is known). Returns '' for empty/unparseable input so callers
 * can omit the date cleanly.
 */
export function formatDe(
  dateIso: string | null | undefined,
  precision: SourceDatePrecision | null = null
): string {
  if (!dateIso) return '';
  const parsed = Date.parse(dateIso);
  if (Number.isNaN(parsed)) return '';
  if (precision === 'year') return String(new Date(parsed).getUTCFullYear());
  return new Date(parsed).toLocaleDateString('de-DE', { year: 'numeric', month: 'long' });
}
