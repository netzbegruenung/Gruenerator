import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * The desktop app's splash window (`apps/desktop/src-tauri/splashscreen.html`) is plain
 * HTML outside every lane, so it is read here as text. Its contrast was measured per pixel
 * in the 400 × 300 window: with `opacity` 0.5–0.85 the text reached 2.5–4.1:1 on the
 * gradient, fully opaque white 5.0–5.4:1 (#6271).
 */
const root = resolve(__dirname, '../../../../..');
const html = readFileSync(resolve(root, 'apps/desktop/src-tauri/splashscreen.html'), 'utf8');

const ruleOf = (selector: string): string => {
  const match = new RegExp(`\\n\\s*\\${selector}\\s*\\{([^}]*)\\}`).exec(html);
  if (!match) throw new Error(`${selector} fehlt im Splash`);
  return match[1];
};

describe('Desktop-Startfenster', () => {
  it.each(['.tagline', '.status', '.version'])('%s ist voll deckend', (selector) => {
    expect(ruleOf(selector)).not.toMatch(/opacity\s*:/);
  });

  it('benennt das Logo und meldet das Laden als Status', () => {
    expect(html).toMatch(/<svg class="logo" role="img" aria-label="Grünerator"/);
    expect(html).toMatch(/<span class="status" role="status">/);
  });

  it('hält die Animationen bei reduzierter Bewegung an', () => {
    expect(html).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^@]*animation: none/);
  });
});
