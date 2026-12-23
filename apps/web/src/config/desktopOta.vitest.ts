import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { withNonces } from '../../scripts/pack-desktop-ota.mjs';

const repo = path.resolve(import.meta.dirname, '../../../..');
const read = (file: string) => readFileSync(path.join(repo, file), 'utf8');
const json = (file: string) => JSON.parse(read(file)) as Record<string, unknown>;

/** What an installed app brings itself and a frontend package cannot change. */
function nativeFingerprint(): string {
  const commands = /generate_handler!\[([^\]]*)\]/.exec(
    read('apps/desktop/src-tauri/src/lib.rs')
  )?.[1];
  const pyodide = /^ {2}pyodide@([^:(]+)/m.exec(read('pnpm-lock.yaml'))?.[1];
  const wheels = read('apps/web/scripts/setup-pyodide.mjs').match(
    /(const PACKAGES = [\s\S]*?\];|https:\/\/files\.pythonhosted\.org\/\S+\.whl)/g
  );
  const { app } = json('apps/desktop/src-tauri/tauri.conf.json') as {
    app: { security: unknown };
  };
  const parts = [
    commands?.replace(/\s/g, ''),
    json('apps/desktop/src-tauri/capabilities/default.json').permissions,
    json('apps/desktop/src-tauri/capabilities/ota.json').permissions,
    app.security,
    pyodide,
    wheels,
  ];
  expect(parts.every(Boolean)).toBe(true);
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16);
}

describe('desktop frontend packages', () => {
  it('raises nativeApi when the frontend needs something installed apps do not have', () => {
    expect(
      json('apps/web/desktop-ota/compat.json').nativeFingerprint,
      [
        'The native side of the desktop app changed (commands, permissions, CSP or Python).',
        'Installed apps get every new frontend without a new app version. If it would break in',
        'them, raise `nativeApi` in apps/web/desktop-ota/compat.json: they then keep their',
        'frontend until the next app release. Set `nativeFingerprint` to the new value either way.',
      ].join('\n')
    ).toBe(nativeFingerprint());
  });

  it('gives every inline script and style the token Tauri swaps for a nonce', () => {
    const html = withNonces(read('apps/web/index.html'));
    const tags = html.match(/<(script|style)[\s>][^>]*>?/gi) ?? [];
    expect(tags.length).toBeGreaterThan(5);
    for (const tag of tags) expect(tag).toMatch(/nonce="__TAURI_(SCRIPT|STYLE)_NONCE__"/);
    expect(withNonces(html)).toBe(html);
  });
});
