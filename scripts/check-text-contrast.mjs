#!/usr/bin/env node
// Ratchet: keine neue Textfarbe, die in einem der beiden Farbmodi unter 4,5:1
// fällt (WCAG 1.4.3). Die Grauleiter ist nur in der Mitte themenfähig
// (grey-400/500 wechseln mit dem Modus, `variables.css`); alle anderen Stufen
// und die dunklen Grüntöne sind feste Farben und tragen nur einen Modus:
//
//   hell kaputt : text-grey-100/200/300 auf Weiß (1,15 / 1,37 / 1,88:1)
//   dunkel kaputt: text-grey-600/700/800, text-primary-600/700/800 und
//                  text-secondary-600/700 auf #1a1a1a (2,99 / 2,23 / 1,53;
//                  2,4 … ; 3,75 …)
//
// Abgeblendete Standardschrift (`text-foreground/70` und weniger, auch mit
// Breakpoint- oder `placeholder:`-Präfix) zählt als hell kaputt: sie fällt auf
// Sand unter 4,5:1.
//
// Für gedämpften Text gibt es `text-muted-foreground` (beide Modi ≥ 5,7:1);
// ein Grünton braucht seine dunkle Stufe auf derselben Zeile
// (`dark:text-primary-400`, `dark:text-secondary-400`). Eine Zeile mit festem
// hellem Grund (`bg-white`, `bg-primary-50` … ohne `dark:bg-`) bleibt auch im
// Dunkelmodus hell und zählt deshalb nicht.
//
// Gezählt wird je Datei gegen eine eingecheckte Baseline: keine Datei darf
// mehr Treffer haben als vorher. Bewusste Ausnahmen (rein dekorativ, mit
// `aria-hidden`) mit `contrast-ok: <Grund>` in derselben oder der Zeile davor
// markieren. Gemessen wird damit nur die Klasse, nicht der Grund, auf dem sie
// steht — die eigentliche Messung ist die axe-Lane (`a11y.yml`).
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const BASELINE_PATH = join(ROOT, 'scripts/text-contrast-baseline.json');

const SCANNED_DIRS = [
  'apps/web/src',
  'packages/chat/src',
  'packages/docs/src',
  'packages/presentations/src',
  'packages/sites/src',
  'packages/ui/src',
];

const B = `(^|[\\s"'\`])`; // Klassengrenze ohne Varianten-Präfix
const E = `(?=[\\s"'\`]|$)`;

const LIGHT_FAIL = new RegExp(`${B}text-grey-(100|200|300)${E}`);
// Abgedunkelte Schrift: #3a3a3a mit 70 % Deckkraft liegt auf Sand bei 4,33:1,
// mit 65 % auf Weiß bei 4,01:1. Erst ab 75 % reicht es in beiden Fällen.
// Breakpoint- und Platzhalter-Varianten zeigen die Farbe im Ruhezustand und
// zählen mit; `hover:`/`focus:` usw. sind Zustände und bleiben außen vor.
const OPACITY_VARIANT = '(?:(?:sm|md|lg|xl|2xl|max-(?:sm|md|lg|xl|2xl)|placeholder):)*';
const OPACITY_FAIL = new RegExp(`${B}${OPACITY_VARIANT}text-foreground/([0-6]?\\d|70)${E}`);
// Text colours that are already a themed token or a fixed white: a further alpha
// (`text-white/70`, `text-muted-foreground/60`) mixes with whatever lies behind
// and lands under 4,5:1 on photos, gradients and sand. Breakpoint and `dark:`
// prefixes show the colour at rest and count; `hover:`/`focus:`/... do not match.
const DISABLED_LINE = /disabled|not-allowed/;
const ALPHA_TEXT_FAIL = new RegExp(
  `${B}(?:(?:sm|md|lg|xl|2xl|max-(?:sm|md|lg|xl|2xl)|dark|placeholder):)*text-(white|primary(-\\d+)?|foreground-muted|muted-foreground|grey-\\d+)/\\d+${E}`
);
// `opacity-NN` (NN < 75) at rest on a line that also sets a text colour dims
// readable text: #3a3a3a at 70 % is 4,33:1 on sand, at 60 % 3,35:1. A state
// (disabled, dragging, loading, rendering, hover reveal) is not a resting
// colour and is exempt; so is a line without a text colour (decorative icon,
// image fade), which a class scan cannot judge.
const DIM_TEXT_FAIL = new RegExp(`${B}${OPACITY_VARIANT}opacity-([1-6]\\d|7[0-4])${E}`);
const HAS_TEXT_COLOR = new RegExp(
  `${B}text-(foreground|foreground-muted|muted-foreground|grey-\\d+|primary(-\\d+)?|secondary(-\\d+)?)${E}`
);
const DIM_STATE =
  /disabled|isDragging|isDisabled|loading|Loading|isRendering|isExporting|generating|isLocked|animate-|(group-)?hover:opacity|focus(-within|-visible)?:opacity|aria-|data-\[/;
const DARK_FAIL = new RegExp(
  `${B}text-(grey-(600|700|800)|primary-(600|700|800)|secondary-(600|700))${E}`
);
const HAS_DARK_TEXT = /dark:text-/;
const FIXED_LIGHT_BG = new RegExp(
  `${B}bg-(white|primary-(50|100)|secondary-(50|100)|grey-(50|100))(\\/\\d+)?${E}`
);

const SKIP_FILE = /\.(vitest|test|spec|stories)\.[tj]sx?$/;

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry.startsWith('.')) continue;
    const full = join(dir, entry);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) walk(full, out);
    else if (/\.[tj]sx?$/.test(entry) && !SKIP_FILE.test(entry)) out.push(full);
  }
  return out;
}

function hitsOf(path) {
  const lines = readFileSync(path, 'utf8').split('\n');
  const hits = [];
  lines.forEach((line, i) => {
    if (/contrast-ok:/.test(line) || /contrast-ok:/.test(lines[i - 1] ?? '')) return;
    if (LIGHT_FAIL.test(line) ||
      OPACITY_FAIL.test(line) ||
      (ALPHA_TEXT_FAIL.test(line) && !DISABLED_LINE.test(line))) {
      hits.push({ line: i + 1, mode: 'hell' });
    } else if (DIM_TEXT_FAIL.test(line) && HAS_TEXT_COLOR.test(line) && !DIM_STATE.test(line)) {
      hits.push({ line: i + 1, mode: 'hell' });
    }
    const fixedLight = FIXED_LIGHT_BG.test(line) && !/dark:bg-/.test(line);
    if (DARK_FAIL.test(line) && !HAS_DARK_TEXT.test(line) && !fixedLight) {
      hits.push({ line: i + 1, mode: 'dunkel' });
    }
  });
  return hits;
}

const counts = {};
const details = {};
for (const dir of SCANNED_DIRS) {
  for (const file of walk(join(ROOT, dir))) {
    const hits = hitsOf(file);
    if (hits.length === 0) continue;
    const rel = relative(ROOT, file);
    counts[rel] = hits.length;
    details[rel] = hits;
  }
}
const total = Object.values(counts).reduce((a, b) => a + b, 0);

if (process.argv.includes('--update-baseline')) {
  const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(BASELINE_PATH, `${JSON.stringify({ total, files: sorted }, null, 2)}\n`);
  console.log(`Baseline aktualisiert: ${total} Treffer in ${Object.keys(counts).length} Dateien.`);
  process.exit(0);
}

let baseline;
try {
  baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'));
} catch {
  console.error(
    `Baseline fehlt (${relative(ROOT, BASELINE_PATH)}). Erzeugen mit:\n  node scripts/check-text-contrast.mjs --update-baseline`
  );
  process.exit(1);
}

const grown = Object.entries(counts).filter(([f, c]) => c > (baseline.files[f] ?? 0));
if (grown.length > 0) {
  console.error('❌ Neue Textfarbe ohne Gegenstück für den anderen Farbmodus:\n');
  for (const [file, count] of grown) {
    console.error(`  ${file}: ${count} (Baseline ${baseline.files[file] ?? 0})`);
    for (const hit of details[file]) console.error(`    Zeile ${hit.line}: kaputt im Modus ${hit.mode}`);
  }
  console.error(
    '\nGedämpfter Text: text-muted-foreground. Grüntöne: dark:text-primary-400 bzw.\n' +
      'dark:text-secondary-400 auf dieselbe Zeile. Rein dekorativ? `contrast-ok: <Grund>`.\n' +
      'Baseline nach Aufräumen senken: node scripts/check-text-contrast.mjs --update-baseline'
  );
  process.exit(1);
}

if (total < baseline.total) {
  console.log(
    `✅ ${baseline.total - total} Treffer weniger als in der Baseline (${total} < ${baseline.total}).\n` +
      '   Baseline senken: node scripts/check-text-contrast.mjs --update-baseline'
  );
} else {
  console.log(`✅ Keine neue Textfarbe ohne Gegenstück (${total}, Baseline ${baseline.total}).`);
}
