import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { HOSTED_FOR_DESKTOP, NOT_IN_DESKTOP_BUILD } from '../../desktopPublicFilesPlugin';

const root = resolve(__dirname, '../../../..');
const registry = readFileSync(
  resolve(root, 'packages/canvas-editor/src/templates/registry.ts'),
  'utf8'
);
const usedPreviews = [...registry.matchAll(/previewImage: '\/([^']+)'/g)].map((m) => m[1]);

describe('files left out of the desktop build', () => {
  it.each([...HOSTED_FOR_DESKTOP, ...NOT_IN_DESKTOP_BUILD])('%s exists under public/', (file) => {
    expect(existsSync(resolve(root, 'apps/web/public', file))).toBe(true);
  });

  it('keeps every template preview', () => {
    expect(usedPreviews.length).toBeGreaterThan(0);
    const missing = usedPreviews.filter((used) =>
      NOT_IN_DESKTOP_BUILD.some((file) => used === file || used.startsWith(`${file}/`))
    );
    expect(missing).toEqual([]);
  });

  // Without CORS the emoji and illustrations load but taint every canvas export.
  it.each(HOSTED_FOR_DESKTOP)('/%s/ is served with CORS for the webview', (dir) => {
    const nginx = readFileSync(resolve(root, 'apps/web/Dockerfile'), 'utf8');
    const start = nginx.indexOf(`location /${dir}/ {`);
    expect(start).toBeGreaterThan(-1);
    expect(nginx.slice(start, nginx.indexOf('}', start))).toContain('mcp-app-cors.conf');
    for (const origin of ['tauri://localhost', 'http://tauri.localhost']) {
      expect(nginx).toContain(`"${origin}" $http_origin;`);
    }
  });
});
