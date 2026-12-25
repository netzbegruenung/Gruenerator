import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// `@gruenerator/sites-design/model` is bundled into the mobile app by Metro. A DOM import here
// (React components, CSS, `react-dom`) would break the app build, so the folder may only import
// the contracts package and its own siblings.
const dir = __dirname;
const ALLOWED = (spec: string) => spec === '@gruenerator/contracts' || spec.startsWith('./');

describe('sites-design model', () => {
  it('imports nothing but @gruenerator/contracts and its own files', () => {
    const offenders: string[] = [];
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.ts') || file.endsWith('.vitest.ts')) continue;
      const source = readFileSync(join(dir, file), 'utf8');
      for (const match of source.matchAll(/(?:from|import)\s+'([^']+)'/g)) {
        const spec = match[1] ?? '';
        if (!ALLOWED(spec)) offenders.push(`${file}: ${spec}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
