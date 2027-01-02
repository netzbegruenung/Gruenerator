import { describe, expect, it } from 'vitest';

import { redactConfirmToken } from './redactConfirmToken';

describe('redactConfirmToken', () => {
  it.each([
    '/mail-eingang?bestaetigen=',
    '/login?redirectTo=%2Fmail-eingang%3Fbestaetigen%3D',
    '/login?next=%252Fmail-eingang%253Fbestaetigen%253D',
  ])('%s<token> loses the token wherever it is in an event', (prefix) => {
    const url = `${prefix}Abc-123_xyz`;
    const event = redactConfirmToken({
      request: { url },
      breadcrumbs: [{ category: 'navigation', data: { from: url, to: '/start' } }],
    });

    expect(JSON.stringify(event)).not.toContain('Abc-123_xyz');
    expect(event.request.url).toBe(`${prefix}[token]`);
  });

  it('keeps an event whose SDK metadata is cyclic, and hands that metadata on', () => {
    const scope: Record<string, unknown> = {};
    scope.self = scope;

    const event = redactConfirmToken({
      request: { url: '/mail-eingang?bestaetigen=Abc' },
      sdkProcessingMetadata: { scope },
    });

    expect(event.request.url).toBe('/mail-eingang?bestaetigen=[token]');
    expect(event.sdkProcessingMetadata.scope).toBe(scope);
  });
});
