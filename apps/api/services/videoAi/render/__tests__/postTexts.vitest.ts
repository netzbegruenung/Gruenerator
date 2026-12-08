import { beforeEach, describe, expect, it, vi } from 'vitest';

const aiObject = vi.fn();
vi.mock('../../../ai/generate.js', () => ({ aiObject }));
const { enforcePostLimits, generatePostTexts, POST_LIMITS } = await import('../postTexts.js');

const WORDS = ['Radwege', 'sind', 'kein', 'Luxus', 'Schulweg', 'Gemeinderat', 'Mütter'];

const texts = (over: Partial<Record<keyof typeof POST_LIMITS, string>> = {}) => ({
  instagram: 'Radwege! #Radwege',
  tiktok: 'Radwege! #Radwege',
  youtube_shorts: 'Radwege sind kein Luxus',
  linkedin: 'Radwege sind kein Luxus.',
  bluesky: 'Radwege sind kein Luxus.',
  mastodon: 'Radwege sind kein Luxus.',
  ...over,
});

const brief = {
  topic: 'Radweg',
  format: '9:16' as const,
  target: null,
  hints: null,
  locale: 'de-DE' as const,
};

describe('enforcePostLimits', () => {
  it('drops hashtags the person never said, keeps spoken ones umlaut-insensitively', () => {
    const out = enforcePostLimits(
      texts({ instagram: 'Radwege jetzt #Radwege #Klimakrise #Muetter #schulweg' }),
      WORDS
    );
    expect(out.instagram).toBe('Radwege jetzt #Radwege #Muetter #schulweg');
  });

  it('caps hashtags per platform and strips them from Shorts', () => {
    const tags = '#Radwege #Luxus #Schulweg #Gemeinderat #Mütter #sind';
    const out = enforcePostLimits(
      texts({
        instagram: `A. ${tags}`,
        linkedin: `A. ${tags}`,
        bluesky: `A. ${tags}`,
        mastodon: `A. ${tags}`,
        youtube_shorts: `A #Radwege`,
      }),
      WORDS
    );
    const count = (s: string) => (s.match(/#/g) ?? []).length;
    expect([
      count(out.instagram),
      count(out.linkedin),
      count(out.bluesky),
      count(out.mastodon),
    ]).toEqual([5, 3, 2, 3]);
    expect(out.youtube_shorts).toBe('A');
  });

  it('cuts a 400-char Bluesky text at a sentence end', () => {
    const sentence = 'Radwege sind kein Luxus für alle Menschen hier.';
    const long = Array(9).fill(sentence).join(' ');
    expect(long.length).toBeGreaterThan(400);
    const out = enforcePostLimits(texts({ bluesky: long }), WORDS);
    expect(out.bluesky.length).toBeLessThanOrEqual(300);
    expect(out.bluesky.endsWith('hier.')).toBe(true);
  });

  it('falls back to a word boundary and an ellipsis without a sentence end', () => {
    const out = enforcePostLimits(texts({ youtube_shorts: 'wort '.repeat(40) }), WORDS);
    expect(out.youtube_shorts.length).toBeLessThanOrEqual(100);
    expect(out.youtube_shorts.endsWith('wort…')).toBe(true);
  });
});

describe('enforcePostLimits edge cases', () => {
  it('replaces an empty text by the hook title cut to the platform limit', () => {
    const hook = 'Radwege sind kein Luxus. '.repeat(8).trim();
    const out = enforcePostLimits(
      texts({ instagram: '#Unsaid', youtube_shorts: '#Radwege' }),
      WORDS,
      hook
    );
    expect(out.instagram).toBe(hook);
    expect(out.youtube_shorts.length).toBeLessThanOrEqual(100);
    expect(out.youtube_shorts.length).toBeGreaterThan(0);
  });

  it('removes the space before punctuation after a dropped hashtag', () => {
    expect(
      enforcePostLimits(texts({ linkedin: 'Radwege #Unsaid, ja #Unsaid.' }), WORDS).linkedin
    ).toBe('Radwege, ja.');
  });

  it('matches NFC and decomposed umlauts', () => {
    const out = enforcePostLimits(texts({ instagram: 'Hi #Mu\u0308tter' }), ['M\u00fctter']);
    expect(out.instagram).toContain('#');
  });

  it('ignores a sentence end below half the limit and a dot between digits', () => {
    const early = `Kurz. ${'wort '.repeat(80)}`;
    const a = enforcePostLimits(texts({ bluesky: early }), WORDS).bluesky;
    expect(a.endsWith('…')).toBe(true);
    const b = enforcePostLimits(
      texts({ bluesky: `${'wort '.repeat(55)}kostet 3.5${' x'.repeat(40)}` }),
      WORDS
    ).bluesky;
    expect(b).not.toMatch(/3\.$/);
  });
});

describe('generatePostTexts', () => {
  beforeEach(() => {
    aiObject.mockReset();
  });
  const input = {
    hookTitle: 'Radwege sind kein Luxus',
    transcriptText: 'Radwege sind kein Luxus.',
    transcriptWords: WORDS,
    brief,
    locale: 'de-DE' as const,
  };

  it('returns every platform as the hook title when the model fails', async () => {
    aiObject.mockResolvedValue({ ok: false, error: 'down' });
    const out = await generatePostTexts(input);
    expect(Object.values(out)).toEqual(Array(6).fill('Radwege sind kein Luxus'));
  });

  it('falls back when the model call rejects or throws, also with non-Errors', async () => {
    aiObject.mockRejectedValue(new Error('boom'));
    expect((await generatePostTexts(input)).bluesky).toBe('Radwege sind kein Luxus');
    aiObject.mockRejectedValue('plain string');
    expect((await generatePostTexts(input)).mastodon).toBe('Radwege sind kein Luxus');
  });

  it('falls back when the model call throws synchronously', async () => {
    aiObject.mockImplementation(() => {
      throw new Error('sync');
    });
    expect((await generatePostTexts(input)).tiktok).toBe('Radwege sind kein Luxus');
  });

  it('sends the Austrian context in the prompt for de-AT and enforces limits on the answer', async () => {
    aiObject.mockResolvedValue({ ok: true, data: texts({ instagram: 'Hallo #Erfunden' }) });
    const out = await generatePostTexts({ ...input, locale: 'de-AT' });
    const call = aiObject.mock.calls[0][0];
    expect(call.lane).toBe('video_ai_posts');
    expect(call.system).toContain('LÄNDERKONTEXT: ÖSTERREICH');
    expect(out.instagram).toBe('Hallo');
    aiObject.mockClear();
    await generatePostTexts(input);
    expect(aiObject.mock.calls[0][0].system).not.toContain('ÖSTERREICH');
  });
});
