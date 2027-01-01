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

/** All values of a colour token, in file order: light, dark (data-theme), dark (prefers-color-scheme). */
function tokenValues(name: string): string[] {
  return [...variables.matchAll(new RegExp(`--${name}:\\s*([^;]+);`, 'g'))].map((m) => {
    const raw = m[1]!.trim();
    const ref = /^var\(--([\w-]+)\)$/.exec(raw);
    return ref ? token(ref[1]!) : raw;
  });
}

describe('Fokusring und Symbole (WCAG 1.4.11, 2.4.11)', () => {
  const [ringLight, ringDark] = tokenValues('color-ring-val');
  const [mutedLight, mutedDark] = tokenValues('color-muted-foreground-val');

  const cases = [
    { name: 'Fokusring --color-ring', light: ringLight!, dark: ringDark! },
    {
      name: 'Symbol in Icon-Knöpfen (text-muted-foreground)',
      light: mutedLight!,
      dark: mutedDark!,
    },
    {
      name: 'Symbol des Fab (grey-700 hell, grey-300 dunkel)',
      light: token('grey-700'),
      dark: token('grey-300'),
    },
  ];
  for (const c of cases) {
    it(`${c.name} hat mindestens 3:1`, () => {
      const results = [
        ...Object.entries(LIGHT).map(([bg, hex]) => [`hell/${bg}`, ratio(c.light, hex)] as const),
        ...Object.entries(DARK).map(([bg, hex]) => [`dunkel/${bg}`, ratio(c.dark, hex)] as const),
      ];
      const failing = results.filter(([, r]) => r < 3).map(([bg, r]) => `${bg} ${r.toFixed(2)}:1`);
      expect(failing).toEqual([]);
    });
  }

  it('kein Fokusring wird durch Deckkraft abgeschwächt (ring-ring/NN unter 100)', () => {
    // Auf Weiß fiel `ring-ring/50` auf 1,80:1, auf Sand 1,72:1, dunkel auf 2,0–2,4:1.
    const out = execSync(
      `git grep -nE "ring-ring/[0-9]+|color-ring-val[^;]*\\) [0-9]+%" -- apps/web/src packages/ui/src packages/chat/src packages/sites/src ':!*.vitest.*' || true`,
      { cwd: root, encoding: 'utf8' }
    ).trim();
    expect(out).toBe('');
  });
});

describe('Titelfeld im Bild-Studio auf dem Verlauf der Menüleiste (WCAG 1.4.3)', () => {
  // Das Titelfeld ist die Eingabe der Titel-Pille; ihre Farben setzt canvasChrome.css.
  const chrome = read('apps/web/src/features/image-studio/canvasChrome.css');
  const inputRule = /\.canvas-title-on-bar \.ec-title-input \{([^}]*)\}/.exec(chrome)?.[1] ?? '';
  const placeholderRule =
    /\.canvas-title-on-bar \.ec-title-input::placeholder \{([^}]*)\}/.exec(chrome)?.[1] ?? '';
  const editor = read('packages/canvas-editor/src/styles/variables.css');
  const gradient = /--editor-menubar-gradient:[^;]*;/.exec(editor)?.[0] ?? '';
  const deep = /--editor-green-deep:\s*(#[0-9a-fA-F]{6})/.exec(editor)?.[1] ?? '';
  const stops = [
    ...gradient.replace('var(--editor-green-deep)', deep).matchAll(/#[0-9a-fA-F]{6}/g),
  ].map((m) => m[0]);

  function mix(a: string, b: string, t: number): string {
    return (
      '#' +
      [1, 3, 5]
        .map((i) =>
          Math.round(
            parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t
          )
            .toString(16)
            .padStart(2, '0')
        )
        .join('')
    );
  }

  /** Field colour over one gradient stop: solid token, or white at some alpha. */
  function fieldOver(stop: string): string {
    const solid = /background:\s*var\(--primary-(\d+)/.exec(inputRule)?.[1];
    if (solid) return token(`primary-${solid}`);
    const alpha = /background:\s*rgba\(255,\s*255,\s*255,\s*([\d.]+)\)/.exec(inputRule)?.[1];
    return alpha ? mix(stop, '#ffffff', Number(alpha)) : stop;
  }

  it('liest den Verlauf (drei Stützstellen) und die Regeln des Titelfelds', () => {
    expect(stops).toHaveLength(3);
    expect(inputRule).toMatch(/color:\s*#ffffff/);
    expect(placeholderRule).toMatch(/color:\s*#ffffff/);
  });

  it('Platzhalter und Text erreichen 4,5:1 an jeder Stelle des Verlaufs', () => {
    const failing = stops
      .map((stop) => [stop, ratio('#ffffff', fieldOver(stop))] as const)
      .filter(([, r]) => r < 4.5)
      .map(([stop, r]) => `${stop} ${r.toFixed(2)}:1`);
    expect(failing).toEqual([]);
  });
});

describe('gedrückter Zustand nicht nur über Farbe (WCAG 1.4.1)', () => {
  it('jede von Hand gesetzte aria-pressed-Klasse trägt ein Merkmal außer der Farbe', () => {
    // Toggle, ToggleGroupItem und Button bringen den Innenrahmen selbst mit; wer
    // `aria-pressed:` von Hand stylt, braucht Rahmen, Ring oder Schriftgewicht dazu.
    const out = execSync(
      `git grep -nE "aria-pressed:" -- apps/web/src packages/ui/src packages/chat/src packages/sites/src ':!*.vitest.*' || true`,
      { cwd: root, encoding: 'utf8' }
    ).trim();
    const colourOnly = out
      .split('\n')
      .filter(Boolean)
      .filter(
        (line) => !/aria-pressed:(inset-ring|ring|font|underline|outline|border-[0-9])/.test(line)
      )
      .map((line) => line.split(':').slice(0, 2).join(':'));
    expect(colourOnly).toEqual([]);
  });
});
