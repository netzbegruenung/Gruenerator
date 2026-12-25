import { type WebSearchLocale } from './types.js';

const AT_MARKER =
  /(österreich|oesterreich|austria|\bwien\b|\bgraz\b|\blinz\b|salzburg|innsbruck|klagenfurt|bregenz|eisenstadt|st\.? ?pölten|tirol|vorarlberg|kärnten|steiermark|burgenland|nationalrat|\.at\b)/i;

/** The user named another country — the question is not about Austria. */
const OTHER_COUNTRY = /(deutschland|bundesrepublik|germany|schweiz|switzerland)/i;

/**
 * An AT user's query, made to find Austrian sources.
 *
 * Measured 29.09.2026 over seven AT-specific queries (AT hosts in the top 10,
 * of 70): GreenPT 9 → 48, Linkup 26 → 48 with "Österreich" appended. A region
 * parameter alone does not do it — GreenPT's `country: 'at'` only moves
 * queries whose terms are already Austrian, and Staan has no Austrian market
 * at all (`de-at` is a 400). Skipped when the query already names Austria or an
 * Austrian place (the suffix adds nothing), names another country (the question
 * is about there), or is scoped to named sites (the suffix would narrow a
 * search the user already aimed).
 */
export function localizeQuery(
  query: string,
  locale: WebSearchLocale | undefined,
  includeDomains?: readonly string[]
): string {
  if (locale !== 'de-AT' || includeDomains?.length) return query;
  if (AT_MARKER.test(query) || OTHER_COUNTRY.test(query)) return query;
  return `${query} Österreich`;
}
