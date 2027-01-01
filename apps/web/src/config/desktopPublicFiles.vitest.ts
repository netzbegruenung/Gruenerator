import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

import { ENGINE_WHEEL_FILES } from '@gruenerator/chat/pyodide';
import { describe, expect, it } from 'vitest';

import {
  HOSTED_FOR_DESKTOP,
  hostedWheels,
  NOT_IN_DESKTOP_BUILD,
} from '../../desktopPublicFilesPlugin';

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

  // Without CORS the emoji and illustrations load but taint every canvas export,
  // and the Python wheels do not load at all.
  it.each([...HOSTED_FOR_DESKTOP, 'pyodide'])('/%s/ is served with CORS for the webview', (dir) => {
    const nginx = readFileSync(resolve(root, 'apps/web/Dockerfile'), 'utf8');
    const start = nginx.indexOf(`location /${dir}/ {`);
    expect(start).toBeGreaterThan(-1);
    expect(nginx.slice(start, nginx.indexOf('}', start))).toContain('mcp-app-cors.conf');
    for (const origin of ['tauri://localhost', 'http://tauri.localhost']) {
      expect(nginx).toContain(`"${origin}" $http_origin;`);
    }
  });

  it('hosts the wheels Pyodide can check and keeps the spreadsheet engines', async () => {
    const pyodide = dirname(createRequire(import.meta.url).resolve('pyodide/package.json'));
    const wheels = await hostedWheels(pyodide);
    expect(wheels.some((file) => file.startsWith('pandas-'))).toBe(true);
    const engines: string[] = Object.values(ENGINE_WHEEL_FILES).flat();
    expect(wheels.filter((file) => engines.includes(file))).toEqual([]);
  });
});
