/**
 * Exact host after stripping `www.` — the same policy as `isLowValueDomain`
 * (domainFilters.ts): a suffix match would silently pull in subdomains nobody
 * vetted.
 */
function bareHost(value: string): string {
  return value.toLowerCase().replace(/^www\./, '');
}

/** A predicate for "this URL is on the block list". */
export function excludedBy(
  excludeDomains: readonly string[] | undefined
): (url: string) => boolean {
  if (!excludeDomains?.length) return () => false;
  const blocked = new Set(excludeDomains.map(bareHost));
  return (url) => {
    try {
      return blocked.has(bareHost(new URL(url).hostname));
    } catch {
      return false;
    }
  };
}
