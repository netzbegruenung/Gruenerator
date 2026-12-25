import { describe, expect, it } from 'vitest';

import { sitesToolsAllowed } from './sitesAccess.js';

describe('sitesToolsAllowed', () => {
  it('gives the web every site tool, with or without the creator', () => {
    expect(sitesToolsAllowed('web', false)).toBe(true);
    expect(sitesToolsAllowed('web', true)).toBe(true);
  });

  it('gives the app the site tools only in the site creator', () => {
    expect(sitesToolsAllowed('app', true)).toBe(true);
    expect(sitesToolsAllowed('app', false)).toBe(false);
    expect(sitesToolsAllowed('app', null)).toBe(false);
  });

  it('gives an unknown client nothing', () => {
    expect(sitesToolsAllowed(null, true)).toBe(false);
  });
});
