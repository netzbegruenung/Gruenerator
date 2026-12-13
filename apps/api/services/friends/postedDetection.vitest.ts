import { describe, expect, it } from 'vitest';

import { matchPostedSuggestion, POSTED_MIN_SIMILARITY } from './postedDetection.js';
import { type SocialPost } from './socialPosts.js';

const post = (publishedAt: string): SocialPost => ({
  url: `https://example.org/${publishedAt}`,
  platform: 'instagram',
  account: 'gruene_x',
  accountKind: null,
  country: 'DE',
  landesverband: null,
  publishedAt,
  text: 'Text',
});

const DAY = '2026-12-10';

describe('matchPostedSuggestion', () => {
  it('trifft einen ähnlichen Post am Tag selbst', () => {
    const p = post('2026-12-10T09:00:00Z');
    expect(matchPostedSuggestion({ day: DAY }, [{ post: p, score: 0.95 }])).toBe(p);
  });

  it('trifft bis 3 Tage danach', () => {
    const p = post('2026-12-13T20:00:00Z');
    expect(matchPostedSuggestion({ day: DAY }, [{ post: p, score: 0.93 }])).toBe(p);
  });

  it('ignoriert einen Post vor dem Tag', () => {
    expect(
      matchPostedSuggestion({ day: DAY }, [{ post: post('2026-12-09T23:00:00Z'), score: 0.99 }])
    ).toBeNull();
  });

  it('ignoriert einen ähnlichen Post 5 Tage später', () => {
    expect(
      matchPostedSuggestion({ day: DAY }, [{ post: post('2026-12-15T10:00:00Z'), score: 0.99 }])
    ).toBeNull();
  });

  it('ignoriert zu geringe Ähnlichkeit', () => {
    expect(
      matchPostedSuggestion({ day: DAY }, [
        { post: post('2026-12-10T10:00:00Z'), score: POSTED_MIN_SIMILARITY - 0.01 },
      ])
    ).toBeNull();
  });

  it('nimmt den ersten passenden Treffer und überspringt unpassende', () => {
    const late = post('2026-12-20T10:00:00Z');
    const ok = post('2026-12-11T10:00:00Z');
    expect(
      matchPostedSuggestion({ day: DAY }, [
        { post: late, score: 0.99 },
        { post: ok, score: 0.91 },
      ])
    ).toBe(ok);
  });
});
