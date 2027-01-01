import { describe, expect, it } from 'vitest';

import { suggestStreet } from './suggestStreet';

describe('suggestStreet', () => {
  it('drops the comma before the number and sets a dash for a range', () => {
    expect(suggestStreet('Musterweg, 6-8')).toBe('Musterweg 6–8');
  });

  it('puts the letter on the house number', () => {
    expect(suggestStreet('Hauptstraße 12 a')).toBe('Hauptstraße 12a');
  });

  it('collapses double spaces', () => {
    expect(suggestStreet('Am  Markt 3')).toBe('Am Markt 3');
  });

  it('suggests nothing for a street that already fits, or an empty one', () => {
    expect(suggestStreet('Musterweg 6–8')).toBeNull();
    expect(suggestStreet('Platz der Republik 1')).toBeNull();
    expect(suggestStreet('  ')).toBeNull();
  });
});
