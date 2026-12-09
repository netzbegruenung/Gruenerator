import { startSuggestionSchema } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { starterSet } from './fallback.js';

describe('starterSet', () => {
  it('has four valid entries per locale, different for Austria', () => {
    const de = starterSet('de-DE');
    const at = starterSet('de-AT');
    expect(de).toHaveLength(4);
    expect(at).toHaveLength(4);
    expect(at).not.toEqual(de);
    for (const s of [...de, ...at]) {
      expect(startSuggestionSchema.safeParse(s).success).toBe(true);
      expect(s.text.length).toBeLessThanOrEqual(60);
    }
  });
});
