import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * `@gruenerator/core/models` trägt die Routen als reine Daten und geht in das
 * Web- und das Mobile-Bundle. Nichts Server-Seitiges darf dort hinein: keine
 * Env-Lesung, keine Node-Importe, keine Geheimnisse, kein Import aus einem
 * anderen Paket. Der Wächter liest den Quelltext (Kommentare zählen nicht).
 */
const MODELS_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../../packages/core/src/models'
);

const FORBIDDEN: [string, RegExp][] = [
  ['node: import', /from\s+['"]node:/],
  ['bare package import', /from\s+['"](?![./])/],
  ['process access', /\bprocess\./],
  ['env access', /\benv\b\s*[.[]/],
  ['require()', /\brequire\s*\(/],
  ['dynamic import', /\bimport\s*\(/],
  ['api key', /API_KEY|SECRET|TOKEN/],
];

function code(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

describe('@gruenerator/core/models stays free of server-only code', () => {
  const files = readdirSync(MODELS_DIR).filter((f) => f.endsWith('.ts'));

  it('finds the model files', () => {
    expect(files).toEqual(
      expect.arrayContaining([
        'catalog.ts',
        'gemmaHosts.ts',
        'providers.ts',
        'routes.ts',
        'specs.ts',
      ])
    );
  });

  it.each(files)('%s has no server-only construct', (file) => {
    const body = code(readFileSync(resolve(MODELS_DIR, file), 'utf8'));
    const hits = FORBIDDEN.filter(([, re]) => re.test(body)).map(([name]) => name);
    expect(hits).toEqual([]);
  });
});
