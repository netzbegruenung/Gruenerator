/**
 * Search Formatting Utilities
 *
 * Pure utility functions for formatting, truncating, and deduplicating
 * search results. Shared across direct search executors and the research
 * orchestrator.
 */

/**
 * Domain as a DISPLAY LABEL: `www.` stripped, `'unknown'` where the URL will
 * not parse — a string that always renders.
 *
 * Not the same function as `extractDomain` in `ChatGraph/nodes/citationUtils.ts`,
 * which keeps `www.` and returns `undefined` on failure so a citation without a
 * parseable URL carries no domain rather than a fake one. Both are right for
 * their side; sharing the name was the only problem.
 */
export function extractDomainLabel(url: string): string {
  try {
    const urlObj = new URL(url);
    return urlObj.hostname.replace('www.', '');
  } catch {
    return 'unknown';
  }
}

/**
 * Format a relevance score as a human-readable string.
 */
export function formatRelevance(score: number): string {
  if (score >= 0.8) return 'Sehr hoch';
  if (score >= 0.6) return 'Hoch';
  if (score >= 0.4) return 'Mittel';
  if (score >= 0.2) return 'Niedrig';
  return 'Gering';
}

/**
 * Lossy inverse of {@link formatRelevance}: the five buckets collapse to three,
 * so Mittel/Niedrig/Gering all come back as 0.5.
 *
 * Prefer the raw `score` that executeDirectSearch ships alongside the label —
 * searchNode does exactly that in `normalizeScore`. This exists for the paths
 * that only kept the label.
 */
export function relevanceLabelToScore(label: string | null | undefined): number {
  if (label === 'Sehr hoch') return 0.9;
  if (label === 'Hoch') return 0.7;
  return 0.5;
}

/**
 * Truncate text to a maximum length, adding ellipsis if needed.
 */
export function truncateText(text: string, maxLength: number): string {
  if (!text) return '';
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLength) return cleaned;
  return cleaned.substring(0, maxLength).trim() + '...';
}
