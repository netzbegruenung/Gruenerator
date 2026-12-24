import { describe, expect, it } from 'vitest';

import { getProduct, isAllowed } from './index.js';

describe('product registry', () => {
  it('leaves the Grünerator unrestricted', () => {
    expect(getProduct('gruenerator').webPaths).toBeNull();
  });

  it('restricts Greendesk', () => {
    expect(getProduct('greendesk').webPaths).not.toBeNull();
  });
});

describe('isAllowed', () => {
  it('treats null as no restriction and a list as exact', () => {
    expect(isAllowed(null, '/sites')).toBe(true);
    expect(isAllowed(['/'], '/')).toBe(true);
    expect(isAllowed(['/'], '/sites')).toBe(false);
    expect(isAllowed([], '/')).toBe(false);
  });
});
