import { describe, expect, it } from 'vitest';

import { freehandVorgabenSchema } from './brief.js';

describe('freehandVorgabenSchema', () => {
  it('needs texts, one list per slide', () => {
    expect(freehandVorgabenSchema.safeParse({ texte: [['A']] }).success).toBe(true);
    expect(freehandVorgabenSchema.safeParse({ motiv: 'x' }).success).toBe(false);
    expect(freehandVorgabenSchema.safeParse({ texte: [] }).success).toBe(false);
    expect(freehandVorgabenSchema.safeParse({ texte: [[]] }).success).toBe(false);
    expect(freehandVorgabenSchema.safeParse({ texte: [['  ']] }).success).toBe(false);
    expect(
      freehandVorgabenSchema.safeParse({ texte: Array.from({ length: 9 }, () => ['A']) }).success
    ).toBe(false);
  });
});
