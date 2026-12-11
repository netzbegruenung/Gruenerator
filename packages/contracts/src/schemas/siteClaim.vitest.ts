import { describe, expect, it } from 'vitest';

import { claimRuns, claimText, SITE_CLAIM_MAX, siteClaimSchema } from './siteClaim.js';
import { isPhotoHeroLayout } from './sites.js';

const text = (value: string, highlight = false) => ({
  type: 'text' as const,
  text: value,
  ...(highlight ? { marks: [{ type: 'highlight' as const }] } : {}),
});
const doc = (...content: ReturnType<typeof text>[]) => ({
  type: 'doc' as const,
  content: [{ type: 'paragraph' as const, content }],
});

const berlin = doc(text('Für ein Berlin, das '), text('zusammenhält', true));

describe('siteClaimSchema', () => {
  it('takes one paragraph with highlighted text', () => {
    expect(siteClaimSchema.parse(berlin)).toEqual(berlin);
  });

  it('rejects a second paragraph, other marks, breaks and overlong text', () => {
    const rejected = [
      { type: 'doc', content: [berlin.content[0], berlin.content[0]] },
      doc({ type: 'text', text: 'x', marks: [{ type: 'bold' }] } as never),
      { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'hardBreak' }] }] },
      doc(text('a'.repeat(SITE_CLAIM_MAX + 1))),
    ];
    for (const value of rejected) expect(siteClaimSchema.safeParse(value).success).toBe(false);
  });
});

describe('claimText', () => {
  it('reads the plain claim', () => {
    expect(claimText(berlin)).toBe('Für ein Berlin, das zusammenhält');
    expect(claimText(undefined)).toBe('');
    expect(claimText(doc(text('   ')))).toBe('');
  });
});

describe('claimRuns', () => {
  it('merges neighbouring runs of the same kind', () => {
    expect(claimRuns(doc(text('Für '), text('ein', true), text(' Berlin', true)))).toEqual([
      { text: 'Für ', highlight: false },
      { text: 'ein Berlin', highlight: true },
    ]);
  });
});

describe('isPhotoHeroLayout', () => {
  it('is true for the layouts that fill the hero with the photo', () => {
    expect(isPhotoHeroLayout('vollbild')).toBe(true);
    expect(isPhotoHeroLayout('karte')).toBe(true);
    expect(isPhotoHeroLayout('portrait')).toBe(false);
    expect(isPhotoHeroLayout(undefined)).toBe(false);
  });
});
