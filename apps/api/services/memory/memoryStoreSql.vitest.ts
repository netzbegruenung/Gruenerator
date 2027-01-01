/**
 * The duplicate lookup normalizes the stored text in SQL with a regex. Written
 * as `'\s+'` inside the `sql` template literal the backslash is lost (`\s`
 * cooks to `s`), Postgres then replaces every run of the letter s, and no
 * sentence containing one ever matches its own duplicate. No type check sees
 * that single character, so this reads the source.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const source = readFileSync(fileURLToPath(new URL('./memoryStore.ts', import.meta.url)), 'utf8');

describe('memoryStore duplicate lookup', () => {
  it('keeps the whitespace class in the SQL regex', () => {
    const calls = source.match(/regexp_replace\([^\n]*/g) ?? [];
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) expect(call).toContain(String.raw`'\\s+'`);
  });
});
