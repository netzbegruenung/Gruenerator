import { readdirSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { NAME_UNITS_MAX, nameUnits } from '../../model/format.js';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('the size of a name', () => {
  it('counts the longest word, wide letters for more and narrow ones for less', () => {
    expect(nameUnits(['Jonas', 'Berger'])).toBe(6);
    expect(nameUnits(['Illi', 'Ott'])).toBeLessThan(nameUnits(['Emma', 'Wim']));
    expect(nameUnits(['Emma', 'Hofmann'])).toBeGreaterThan(nameUnits(['Jonas', 'Berger']));
  });

  it('breaks after a hyphen, as the browser does', () => {
    expect(nameUnits(['Mühlenbeck-Schwarzenberger'])).toBe(nameUnits(['Schwarzenberger']));
  });

  it('stays within the sizes the stylesheet knows', () => {
    const css = read('../../styles/format-name.css');
    for (let units = 1; units <= NAME_UNITS_MAX; units += 1)
      expect(css).toContain(`[data-name-units='${units}'] {\n  --site-name-units: ${units};`);
    expect(nameUnits(['Donaudampfschifffahrtsgesellschaftskapitän'])).toBe(NAME_UNITS_MAX);
    expect(nameUnits([])).toBe(1);
  });

  it.each(readdirSync(new URL('.', import.meta.url)).filter((f) => /^[A-Z].*\.tsx$/.test(f)))(
    '%s names no font weight or line height the theme does not have',
    (file) => {
      expect(read(`./${file}`)).not.toMatch(
        /site:(?:font-(?:semi)?bold|font-medium|leading-tight)/
      );
    }
  );
});
