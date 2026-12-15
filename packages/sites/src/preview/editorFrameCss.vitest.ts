import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/**
 * The editor frame's own CSS (injected into the preview iframe) must not hardcode a focus-ring
 * colour: on a white photo under the 60 % black overlay a fixed green reaches only ~1.55:1
 * (WCAG 1.4.11 needs 3:1). The rings use the ground's `--site-color-focus` token instead.
 */
const src = readFileSync(new URL('./SitePreviewFrame.tsx', import.meta.url), 'utf8');
const css = /const EDITOR_FRAME_CSS = `([\s\S]*?)`;/.exec(src)?.[1] ?? '';

describe('EDITOR_FRAME_CSS', () => {
  it('is present in SitePreviewFrame.tsx', () => {
    expect(css).not.toBe('');
  });
  it('draws every focus ring and the insert marker with var(--site-color-focus), no fixed green', () => {
    expect(css).not.toMatch(/outline:[^;}]*#[0-9a-f]{6}/i);
    expect(css).not.toMatch(/box-shadow:[^;}]*#[0-9a-f]{6}/i);
    expect(css).toMatch(/outline: 2px dashed var\(--site-color-focus\)/);
    expect(css).toMatch(/outline: 2px solid var\(--site-color-focus\)/);
    expect(css).toMatch(/outline: 3px solid var\(--site-color-focus\)/);
    expect(css).toMatch(/box-shadow: inset 0 -4px 0 var\(--site-color-focus\)/);
  });
});
