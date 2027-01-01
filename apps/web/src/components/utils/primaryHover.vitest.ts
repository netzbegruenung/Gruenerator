/**
 * Drift guard: a solid primary button rests on `bg-primary-600` (white text
 * needs that shade for 4.5:1). A `hover:bg-primary-600` next to it is the same
 * colour, so the hover shows nothing. Use `hover:bg-primary-600/90`.
 *
 * Per line: a line that carries the resting `bg-primary-600` and a hover to the
 * same shade without an opacity suffix is a hit.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const REPO_ROOT = fileURLToPath(new URL('../../../../../', import.meta.url));

function walk(dir: string, out: string[]): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry.name) && !entry.name.includes('.vitest.')) out.push(full);
  }
  return out;
}

function roots(): string[] {
  const dirs = [join(REPO_ROOT, 'apps/web/src')];
  for (const pkg of readdirSync(join(REPO_ROOT, 'packages'))) {
    if (pkg.startsWith('.')) continue;
    try {
      readdirSync(join(REPO_ROOT, 'packages', pkg, 'src'));
      dirs.push(join(REPO_ROOT, 'packages', pkg, 'src'));
    } catch {
      // package without src
    }
  }
  return dirs;
}

describe('Primär-Buttons: Hover unterscheidet sich vom Ruhezustand', () => {
  it('kein hover:bg-primary-600 neben bg-primary-600', () => {
    const hits: string[] = [];
    for (const file of roots().flatMap((d) => walk(d, []))) {
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          const tokens = line.split(/[\s'"`]+/);
          const resting = tokens.includes('bg-primary-600');
          const sameHover = tokens.some((t) => t.endsWith('hover:bg-primary-600'));
          if (resting && sameHover) hits.push(`${relative(REPO_ROOT, file)}:${i + 1}`);
        });
    }
    expect(hits).toEqual([]);
  });
});
