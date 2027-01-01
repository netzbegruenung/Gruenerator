/**
 * Guard: services/hocuspocus carries copies of `SITE_ROLE_SQL` and `DOCUMENT_SITE_SQL` (no runtime
 * dependency on apps/api).
 * Both must stay identical, whitespace aside.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));

function extract(file: string, name: string): string {
  const match = new RegExp(`export const ${name} = \`([\\s\\S]*?)\`;`).exec(
    readFileSync(file, 'utf8')
  );
  if (!match?.[1]) throw new Error(`${name} not found in ${file}`);
  return match[1].replace(/\s+/g, ' ').trim();
}

describe('site SQL copies', () => {
  it.each(['SITE_ROLE_SQL', 'DOCUMENT_SITE_SQL'])(
    'API and Hocuspocus carry the same %s',
    (name) => {
      const api = extract(resolve(here, 'siteRoleSql.ts'), name);
      const hocuspocus = extract(
        resolve(here, '../../../../services/hocuspocus/src/siteRoleSql.ts'),
        name
      );
      expect(api.length).toBeGreaterThan(100);
      expect(hocuspocus).toBe(api);
    }
  );
});
