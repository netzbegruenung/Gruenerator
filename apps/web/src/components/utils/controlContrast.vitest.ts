import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * WCAG 1.4.11: where a border or track is the only thing that shows a control,
 * it needs 3:1 against the page. Reads the classes of the shared primitives and
 * the grey scale from `variables.css`, and checks them against the light page
 * (white, sand) and the dark page (elevation 1 and 2).
 */
const root = resolve(__dirname, '../../../../..');
const read = (path: string) => readFileSync(resolve(root, path), 'utf8');

const variables = read('apps/web/src/assets/styles/common/variables.css');
const token = (name: string): string => {
  const m = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(variables);
  if (!m?.[1]) throw new Error(`--${name} fehlt in variables.css`);
  return m[1];
};

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const LIGHT = { weiß: '#ffffff', sand: token('neutral-600') };
const DARK = { 'Ebene 1': token('dark-elevation-1'), 'Ebene 2': token('dark-elevation-2') };

/** The grey shade a class pattern sets, light and dark (dark falls back to light). */
function shades(file: string, light: RegExp, dark: RegExp) {
  const src = read(file);
  const l = light.exec(src)?.[1];
  if (!l) throw new Error(`${file}: Klasse ${light} nicht gefunden`);
  const d = dark.exec(src)?.[1] ?? l;
  return { light: token(`grey-${l}`), dark: token(`grey-${d}`) };
}

const CONTROLS = [
  {
    name: 'Rahmen der Checkbox',
    ...shades(
      'packages/ui/src/components/checkbox.tsx',
      /[\s'"]border-grey-(\d+)/,
      /dark:border-grey-(\d+)/
    ),
  },
  {
    name: 'Spur des ausgeschalteten Schalters',
    ...shades(
      'packages/ui/src/components/switch.tsx',
      /[\s'"]data-\[state=unchecked\]:bg-grey-(\d+)/,
      /dark:data-\[state=unchecked\]:bg-grey-(\d+)/
    ),
  },
  {
    name: 'Rahmen des Eingabefelds',
    ...shades('packages/ui/src/components/input.tsx', /rounded-sm border border-grey-(\d+)/, /$^/),
  },
  {
    name: 'Rahmen des mehrzeiligen Eingabefelds',
    ...shades(
      'packages/ui/src/components/textarea.tsx',
      /rounded-sm border border-grey-(\d+)/,
      /$^/
    ),
  },
  {
    name: 'Rahmen der Eingabegruppe',
    ...shades(
      'packages/ui/src/components/input-group.tsx',
      /rounded-md border border-grey-(\d+)/,
      /$^/
    ),
  },
  {
    name: 'Rahmen der CSS-Eingabefelder (--input-border)',
    ...shades(
      'apps/web/src/assets/styles/common/variables.css',
      /--input-border:\s*1px solid var\(--grey-(\d+)\)/,
      /$^/
    ),
  },
  {
    name: 'Spur des Schiebereglers',
    ...shades(
      'packages/ui/src/components/slider.tsx',
      /rounded-full bg-grey-(\d+)/,
      /rounded-full bg-grey-\d+ dark:bg-grey-(\d+)/
    ),
  },
  {
    name: 'Rahmen des Auswahlfelds (Select)',
    ...shades(
      'packages/ui/src/components/select.tsx',
      /rounded-md border border-grey-(\d+) /,
      /$^/
    ),
  },
  {
    name: 'inaktiver Punkt der Seitenanzeige',
    ...shades('packages/ui/src/components/dot-indicators.tsx', /w-1\.5 bg-grey-(\d+)/, /$^/),
  },
  {
    name: 'Rand des aktiven Tabs',
    ...shades(
      'packages/ui/src/components/tabs.tsx',
      /\[--tabs-active-border:var\(--color-grey-(\d+)\)\]/,
      /dark:\[--tabs-active-border:var\(--color-grey-(\d+)\)\]/
    ),
  },
  // `border-input` (Toggle, Combobox, Kalender) liest dieses Token: hell der erste
  // Treffer, dunkel die beiden folgenden (data-theme und prefers-color-scheme).
  ...(() => {
    const hexes = [...variables.matchAll(/--color-input-val:\s*(#[0-9a-fA-F]{6})/g)].map(
      (m) => m[1]!
    );
    return [
      { name: 'Token --color-input-val', light: hexes[0]!, dark: hexes[1]! },
      { name: 'Token --color-input-val (prefers-color-scheme)', light: hexes[0]!, dark: hexes[2]! },
    ];
  })(),
];

describe('Kontrast von Bedienelementen (WCAG 1.4.11)', () => {
  for (const c of CONTROLS) {
    it(`${c.name} hat mindestens 3:1`, () => {
      const results = [
        ...Object.entries(LIGHT).map(([bg, hex]) => [`hell/${bg}`, ratio(c.light, hex)] as const),
        ...Object.entries(DARK).map(([bg, hex]) => [`dunkel/${bg}`, ratio(c.dark, hex)] as const),
      ];
      const failing = results.filter(([, r]) => r < 3).map(([bg, r]) => `${bg} ${r.toFixed(2)}:1`);
      expect(failing).toEqual([]);
    });
  }
});

describe('handgeschriebene Eingabefelder (WCAG 1.4.11)', () => {
  it('kein Feld mit bg-input-bg trägt einen Rahmen unter grey-500', () => {
    const files = execSync(
      `grep -rlE "bg-input-bg" apps/web/src packages/chat/src packages/ui/src packages/sites/src --include=*.tsx`,
      { cwd: root, encoding: 'utf8' }
    )
      .split('\n')
      .filter(Boolean);
    const weak: string[] = [];
    for (const file of files) {
      read(file)
        .split('\n')
        .forEach((line, i) => {
          if (/bg-input-bg/.test(line) && /(^|[\s'"`])border-grey-[1-4]00(?![\w-])/.test(line)) {
            weak.push(`${file}:${i + 1}`);
          }
        });
    }
    expect(weak).toEqual([]);
  });

  it('im Dunkelmodus trägt kein Feld mit bg-input-bg einen Rahmen über grey-500', () => {
    // Dunkel liegt bg-input-bg auf --dark-elevation-2 (#242424): grey-500 (#7c7c7c)
    // erreicht 3,72:1, grey-600 nur 2,66:1 und grey-700 1,99:1.
    const files = execSync(
      `grep -rlE "bg-input-bg" apps/web/src packages/chat/src packages/ui/src packages/sites/src --include=*.tsx`,
      { cwd: root, encoding: 'utf8' }
    )
      .split('\n')
      .filter(Boolean);
    const weak: string[] = [];
    for (const file of files) {
      read(file)
        .split('\n')
        .forEach((line, i) => {
          if (/bg-input-bg/.test(line) && /dark:border-grey-[6-9]00(?![\w-])/.test(line)) {
            weak.push(`${file}:${i + 1}`);
          }
        });
    }
    expect(weak).toEqual([]);
  });
});
