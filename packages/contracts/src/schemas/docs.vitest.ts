import { describe, expect, it } from 'vitest';

import { collabSubtypeSchema } from './docs.js';

describe('pdf subtype', () => {
  it('is a valid collaborative subtype', () => {
    expect(collabSubtypeSchema.parse('pdf')).toBe('pdf');
  });
});
