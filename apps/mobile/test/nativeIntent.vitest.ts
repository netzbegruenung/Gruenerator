import { describe, expect, it } from 'vitest';

import { redirectSystemPath } from '../app/+native-intent';

describe('redirectSystemPath', () => {
  it('opens a web project invitation on the app join screen', () => {
    expect(
      redirectSystemPath({ path: 'https://gruenerator.eu/join-group/abc123', initial: true })
    ).toBe('/gruppen-join/abc123');
  });

  it('keeps web paths the app shares with the web', () => {
    expect(
      redirectSystemPath({ path: 'https://gruenerator.eu/marktplatz?art=rezept', initial: false })
    ).toBe('/marktplatz?art=rezept');
  });

  it('leaves the app scheme to the router', () => {
    const path = 'gruenerator://auth/callback?code=x';
    expect(redirectSystemPath({ path, initial: true })).toBe(path);
  });
});
