import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { NOT_IN_DESKTOP_BUILD } from '../../desktopPublicFilesPlugin';

const root = resolve(__dirname, '../../../..');
const registry = readFileSync(
  resolve(root, 'packages/canvas-editor/src/templates/registry.ts'),
  'utf8'
);
const usedPreviews = [...registry.matchAll(/previewImage: '\/([^']+)'/g)].map((m) => m[1]);

describe('files left out of the desktop build', () => {
  it.each(NOT_IN_DESKTOP_BUILD)('%s exists under public/', (file) => {
    expect(existsSync(resolve(root, 'apps/web/public', file))).toBe(true);
  });

  it('keeps every template preview', () => {
    expect(usedPreviews.length).toBeGreaterThan(0);
    const missing = usedPreviews.filter((used) =>
      NOT_IN_DESKTOP_BUILD.some((file) => used === file || used.startsWith(`${file}/`))
    );
    expect(missing).toEqual([]);
  });
});
