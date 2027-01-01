import { describe, expect, it } from 'vitest';

import { startSuggestionsResponseSchema } from './startSuggestions.js';

const one = { text: 'Pressemitteilung zum Kita-Antrag', kind: 'text' as const };

describe('startSuggestionsResponseSchema', () => {
  it('accepts a ready response', () => {
    expect(startSuggestionsResponseSchema.parse({ status: 'ready', suggestions: [one] })).toEqual({
      status: 'ready',
      suggestions: [one],
    });
  });

  it('rejects an unknown kind', () => {
    expect(() =>
      startSuggestionsResponseSchema.parse({
        status: 'ready',
        suggestions: [{ ...one, kind: 'video' }],
      })
    ).toThrow();
  });

  it('rejects more than five suggestions', () => {
    expect(() =>
      startSuggestionsResponseSchema.parse({ status: 'ready', suggestions: Array(6).fill(one) })
    ).toThrow();
  });

  it('rejects an unknown status', () => {
    expect(() =>
      startSuggestionsResponseSchema.parse({ status: 'pending', suggestions: [] })
    ).toThrow();
  });
});
