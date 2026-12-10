import { describe, expect, it } from 'vitest';

import { decideRequest, type RequestPolicy } from './requestPolicy.js';

const policy: RequestPolicy = {
  appOrigin: 'https://gruenerator.eu',
  imageHosts: ['images.unsplash.com'],
};

describe('decideRequest', () => {
  it('gives the asset token only to the instance API', () => {
    expect(decideRequest('https://gruenerator.eu/api/share/abc/preview', policy)).toEqual({
      action: 'continue',
      withAssetToken: true,
    });
    expect(decideRequest('https://gruenerator.eu/assets/index.js', policy)).toEqual({
      action: 'continue',
      withAssetToken: false,
    });
    expect(decideRequest('https://images.unsplash.com/photo-1', policy)).toEqual({
      action: 'continue',
      withAssetToken: false,
    });
  });

  it('aborts internal and foreign hosts', () => {
    for (const url of [
      'http://hocuspocus:1251/internal/canvas/x/state',
      'http://169.254.169.254/latest/meta-data/',
      'http://images.unsplash.com/photo-1',
      'https://gruenerator.eu.evil.example/api/share/x',
      'file:///etc/passwd',
    ]) {
      expect(decideRequest(url, policy).action, url).toBe('abort');
    }
  });

  it('lets inline sources through', () => {
    expect(decideRequest('data:image/png;base64,AAAA', policy).action).toBe('continue');
  });
});
