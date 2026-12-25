import { describe, expect, it } from 'vitest';

import { isSiteImage } from './sites.js';
import {
  canonicalUnsplashUrl,
  collectUnsplashUrls,
  isUnsplashPhotoUrl,
  unsplashPhotoPath,
} from './unsplash.js';

const STORED = 'https://images.unsplash.com/photo-1500000000000-abcdef123456?ixid=M3w1MDB8MHwx';

describe('Unsplash photos on sites', () => {
  it('stores what the API hands out as path plus ixid, nothing else', () => {
    expect(
      canonicalUnsplashUrl(
        'https://images.unsplash.com/photo-1500000000000-abcdef123456?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w1MDB8MHwx&ixlib=rb-4.1.0&q=80&w=1080'
      )
    ).toBe(STORED);
    expect(canonicalUnsplashUrl('https://images.unsplash.com/photo-1500000000000-abc')).toBeNull();
    expect(canonicalUnsplashUrl('https://evil.example/photo-1500000000000-abc?ixid=x')).toBeNull();
    expect(
      canonicalUnsplashUrl('https://images.unsplash.com/premium_photo-1500000000000-abc?ixid=x')
    ).toBeNull();
  });

  it('a site accepts the stored form only', () => {
    expect(isSiteImage(STORED)).toBe(true);
    expect(isUnsplashPhotoUrl(`${STORED}&w=800`)).toBe(false);
    expect(isSiteImage(`${STORED}&w=800`)).toBe(false);
    expect(isSiteImage('http://images.unsplash.com/photo-1500000000000-abc?ixid=x')).toBe(false);
    expect(isSiteImage('https://images.unsplash.com.evil/photo-1500000000000-abc?ixid=x')).toBe(
      false
    );
  });

  it('keys a credit by the photo path', () => {
    expect(unsplashPhotoPath(STORED)).toBe('photo-1500000000000-abcdef123456');
    expect(unsplashPhotoPath('/api/share/abcdef/preview')).toBeNull();
  });

  it('finds every stored URL anywhere in a value', () => {
    const found = collectUnsplashUrls({
      profile_image: STORED,
      pages: [{ blocks: [{ imageUrl: '/api/share/abcdef/preview' }, { list: [STORED, 'x'] }] }],
      n: 3,
      none: null,
    });
    expect([...found]).toEqual([STORED]);
  });
});
