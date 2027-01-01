import { describe, expect, it } from 'vitest';

import { completeSocialLink } from './siteSocialLink.js';

describe('completeSocialLink', () => {
  it.each([
    ['instagram', 'instagram.com/anna', 'https://instagram.com/anna'],
    ['instagram', 'www.instagram.com/anna.b/', 'https://www.instagram.com/anna.b/'],
    ['instagram', '@anna.beispiel', 'https://www.instagram.com/anna.beispiel/'],
    ['instagram', 'anna_beispiel', 'https://www.instagram.com/anna_beispiel/'],
    ['instagram', ' max.muster ', 'https://www.instagram.com/max.muster/'],
    ['facebook', 'annabeispiel', 'https://www.facebook.com/annabeispiel'],
    ['twitter', '@anna', 'https://x.com/anna'],
    ['linkedin', 'anna-beispiel', 'https://www.linkedin.com/in/anna-beispiel'],
    ['youtube', '@annabeispiel', 'https://www.youtube.com/@annabeispiel'],
    ['mastodon', '@anna@gruene.social', 'https://gruene.social/@anna'],
    ['mastodon', 'gruene.social/@anna', 'https://gruene.social/@anna'],
  ] as const)('%s: %s → %s', (platform, input, expected) => {
    expect(completeSocialLink(platform, input)).toBe(expected);
  });

  it('keeps full addresses, empty input and what it cannot read', () => {
    expect(completeSocialLink('instagram', 'https://instagram.com/anna')).toBe(
      'https://instagram.com/anna'
    );
    expect(completeSocialLink('instagram', 'javascript:alert(1)')).toBe('javascript:alert(1)');
    expect(completeSocialLink('instagram', '')).toBe('');
    expect(completeSocialLink('instagram', 'anna beispiel')).toBe('anna beispiel');
  });
});
