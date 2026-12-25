/**
 * URL slugs from names, shared by notebooks, projects (re-exported by `@gruenerator/shared`) and
 * the pages of a site.
 */
const COMBINING_DIACRITICS = /[\u0300-\u036f]/g;

/**
 * Turn an arbitrary user-supplied name into a URL-safe slug fragment.
 * German umlauts and ß are transliterated (ä→ae, ö→oe, ü→ue, ß→ss) so
 * "Bürger*innen" stays readable as "buerger-innen" instead of collapsing
 * to "brger-innen". Remaining diacritics (e.g. French accents) are still
 * stripped via NFD because there's no single-locale transliteration that
 * makes sense for everything. Non-alphanumerics become `-`, repeats
 * collapsed, length capped at 40 chars. Empty results (e.g. all-emoji
 * titles) fall back to `fallback` (default "notebook"; pass "gruppe" etc.
 * for other resource types).
 */
const GERMAN_TRANSLITERATIONS: Array<[RegExp, string]> = [
  [/ä/g, 'ae'],
  [/ö/g, 'oe'],
  [/ü/g, 'ue'],
  [/Ä/g, 'Ae'],
  [/Ö/g, 'Oe'],
  [/Ü/g, 'Ue'],
  [/ß/g, 'ss'],
];

export function slugifyName(name: string, fallback = 'notebook', maxLength = 40): string {
  let transliterated = name;
  for (const [pattern, replacement] of GERMAN_TRANSLITERATIONS) {
    transliterated = transliterated.replace(pattern, replacement);
  }
  const normalized = transliterated
    .normalize('NFD')
    .replace(COMBINING_DIACRITICS, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    // The line above collapses every run into a single '-', so one dash per
    // end is all there is to strip — and an unquantified pattern cannot
    // backtrack (CodeQL js/polynomial-redos).
    .replace(/^-|-$/g, '')
    .slice(0, maxLength)
    .replace(/-$/, '');
  return normalized || fallback;
}
