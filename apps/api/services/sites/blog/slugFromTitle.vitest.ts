import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../database/services/PostgresService.js', () => ({ getPostgresInstance: vi.fn() }));

import { slugFromTitle } from './postService.js';

describe('slugFromTitle', () => {
  it('keeps a short title whole', () => {
    expect(slugFromTitle('Mehr Bäume für die Wiehre')).toBe('mehr-baeume-fuer-die-wiehre');
  });

  it('shortens a long title at a word, never in the middle of one', () => {
    const slug = slugFromTitle(
      'Lastenrad-Sharing: Ein Gewinn für die Wiehre und alle, die dort jeden Tag unterwegs sind'
    );
    expect(slug).toBe('lastenrad-sharing-ein-gewinn-fuer-die-wiehre-und-alle-die');
    expect(slug.length).toBeLessThanOrEqual(60);
  });

  it('never gives an address the blog reserves', () => {
    expect(slugFromTitle('Kategorie')).toBe('artikel-kategorie');
    expect(slugFromTitle('🎉')).toBe('artikel');
  });
});
