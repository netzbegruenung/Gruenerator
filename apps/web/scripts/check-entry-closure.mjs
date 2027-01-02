#!/usr/bin/env node
// Size guard for what the web app loads before it can start (#5891).
//
// Everything the entry reaches through static imports has to arrive before React
// can mount. One `import { x } from '…'` in a file on that path can add a whole
// library, and nobody sees it in review. This reads the chunk graph from Vite's
// manifest (`vite build --manifest`) and compares two sizes with their limits:
//
//   entry  index.html's script and its static imports: every page pays this
//   start  the same plus the page and the tab that /start shows first
//
// Sizes are Brotli at the highest level, which is how the image serves them
// (precompressed). The limits sit in boot-budget.json.
//
// `build:check` builds with a dummy VITE_SENTRY_DSN: without one the bundler
// drops the error monitoring code, and a static import of it would go unnoticed.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants } from 'node:zlib';

const webDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const buildDir = join(webDir, 'build');
const budget = JSON.parse(readFileSync(join(webDir, 'boot-budget.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(join(buildDir, '.vite/manifest.json'), 'utf8'));

const ROOTS = {
  entry: ['index.html'],
  start: [
    'index.html',
    'src/features/workplace/StartPage.tsx',
    'src/features/workplace/tabs/ArbeitenTab.tsx',
  ],
};

function staticClosure(roots) {
  const seen = new Set();
  const queue = [...roots];
  while (queue.length > 0) {
    const key = queue.pop();
    if (seen.has(key)) continue;
    const chunk = manifest[key];
    if (!chunk) {
      console.error(
        `check-entry-closure: "${key}" is not in the manifest. If the file moved, update ROOTS.`
      );
      process.exit(1);
    }
    seen.add(key);
    queue.push(...(chunk.imports ?? []));
  }
  return [...new Set([...seen].map((key) => manifest[key].file))].filter((file) =>
    file.endsWith('.js')
  );
}

const sizes = new Map();
function brotliSize(file) {
  if (!sizes.has(file)) {
    const source = readFileSync(join(buildDir, file));
    sizes.set(
      file,
      brotliCompressSync(source, {
        params: {
          [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
          [constants.BROTLI_PARAM_SIZE_HINT]: source.length,
        },
      }).length
    );
  }
  return sizes.get(file);
}

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
let failed = false;

for (const [name, roots] of Object.entries(ROOTS)) {
  const files = staticClosure(roots).sort((a, b) => brotliSize(b) - brotliSize(a));
  const total = files.reduce((sum, file) => sum + brotliSize(file), 0);
  const limit = budget[name].maxBrotliKB * 1024;
  const over = total > limit;
  failed ||= over;
  console.log(
    `${over ? '✗' : '✓'} ${name}: ${files.length} files, ${kb(total)} Brotli (limit ${kb(limit)})`
  );
  for (const file of files.slice(0, 8)) console.log(`    ${kb(brotliSize(file))}  ${file}`);
}

if (failed) {
  console.error(
    '\nOver the limit: something new is statically imported on the way to the first render.\n' +
      'Load it with import() / React.lazy. Mind that an import() does not help while another\n' +
      'file on the same path still imports the module statically. If it really is needed\n' +
      'before the first render, raise apps/web/boot-budget.json in the same PR and say why.'
  );
  process.exit(1);
}
