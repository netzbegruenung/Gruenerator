import { describe, expect, it } from 'vitest';

import { assertProductConfig } from './product.js';

const ok = {
  product: 'greendesk',
  instanceId: 'greendesk',
  primaryDomain: 'desk.example',
} as const;

describe('assertProductConfig', () => {
  it('starts with a complete Greendesk config', () => {
    expect(() => assertProductConfig(ok)).not.toThrow();
    expect(() => assertProductConfig({ ...ok, instanceId: 'greendesk-local' })).not.toThrow();
  });

  it.each([undefined, 'greendsk', 'production'])('refuses instance %s', (instanceId) => {
    expect(() => assertProductConfig({ ...ok, instanceId })).toThrow(/INSTANCE_ID/);
  });

  it.each([undefined, ''])('refuses the domain "%s"', (primaryDomain) => {
    expect(() => assertProductConfig({ ...ok, primaryDomain })).toThrow(/PRIMARY_DOMAIN/);
  });

  it('refuses a Greendesk instance in a Grünerator image', () => {
    expect(() => assertProductConfig({ ...ok, product: 'gruenerator' })).toThrow(/PRODUCT/);
  });

  it.each([undefined, 'typo', 'production', 'bgst'])(
    'keeps the Grünerator starting with instance %s',
    (instanceId) => {
      expect(() =>
        assertProductConfig({ product: 'gruenerator', instanceId, primaryDomain: undefined })
      ).not.toThrow();
    }
  );
});
