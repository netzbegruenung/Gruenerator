import { describe, expect, it } from 'vitest';

import { buildChatbotSlug, extractSlugSuffix, slugSuffixFrom } from './slug.js';

describe('slugSuffixFrom', () => {
  it('builds a six-character suffix that extractSlugSuffix recognises', () => {
    const suffix = slugSuffixFrom((n) => Uint8Array.from({ length: n }, (_, i) => i * 7));
    expect(suffix).toHaveLength(6);
    expect(extractSlugSuffix(`mein-agent-${suffix}`)).toBe(suffix);
  });

  it('rejects bytes that would bias the alphabet and draws again', () => {
    let calls = 0;
    const suffix = slugSuffixFrom((n) => {
      calls += 1;
      // Erster Zug: nur verworfene Bytes (≥ 224 bei 56 Zeichen), dann gültige.
      return new Uint8Array(n).fill(calls === 1 ? 255 : 0);
    });
    expect(calls).toBe(2);
    expect(suffix).toBe('aaaaaa');
  });
});

describe('buildChatbotSlug', () => {
  it('slugifies the name and keeps the suffix extractable', () => {
    const slug = buildChatbotSlug('Frag Anna Müller', 'ab3xK9');
    expect(slug).toBe('frag-anna-mueller-ab3xK9');
    expect(extractSlugSuffix(slug)).toBe('ab3xK9');
  });

  it('falls back to "chatbot" for a name without letters', () => {
    expect(buildChatbotSlug('!!!', 'ab3xK9')).toBe('chatbot-ab3xK9');
  });
});
