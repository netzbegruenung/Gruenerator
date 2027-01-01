// Welche Pfade zu welchem Image gehören, gelesen aus der einen Liste in
// .github/workflows/build-images.yml. Leser: check-image-build-filters.mjs und der
// Changelog (apps/api/changelog/deployedPrs.ts).

/** paths-filter-Glob → RegExp; hier kommen nur `**` und `*` vor. */
function globToRegExp(glob) {
  const source = glob
    .split(/(\*\*\/?|\*)/)
    .map((part) => {
      if (part === '**/') return '(?:.*/)?';
      if (part === '**') return '.*';
      if (part === '*') return '[^/]*';
      return part.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('');
  return new RegExp(`^${source}$`);
}

export const matchesAny = (globs, path) => globs.some((g) => globToRegExp(g).test(path));

/** Die `filters: |`-Blockskalar aus dem detect-changes-Job: Schlüssel → Pfade, Anker aufgelöst. */
export function parseFilters(workflowText) {
  const workflow = workflowText.split('\n');
  const start = workflow.findIndex((l) => /^\s+filters: \|\s*$/.test(l));
  if (start === -1) throw new Error('build-images.yml: kein "filters: |"-Block gefunden');
  const filters = new Map();
  const anchors = new Map();
  let current = null;
  for (const line of workflow.slice(start + 1)) {
    const key = /^ {12}([\w-]+):(?:\s*&([\w-]+))?\s*$/.exec(line);
    if (key) {
      current = [];
      filters.set(key[1], current);
      if (key[2]) anchors.set(key[2], current);
      continue;
    }
    const path = /^ {14}- '(.+)'\s*$/.exec(line);
    if (path && current) {
      current.push(path[1]);
      continue;
    }
    const alias = /^ {14}- \*([\w-]+)\s*$/.exec(line);
    if (alias && current) {
      const target = anchors.get(alias[1]);
      if (!target) throw new Error(`build-images.yml: Alias *${alias[1]} vor seinem Anker`);
      current.push(...target);
      continue;
    }
    if (line.trim() !== '') break; // Blockskalar endet an der ersten flacheren Zeile
  }
  return filters;
}
