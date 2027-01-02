import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

// The hook lives inline in index.html, so that it exists before the tracker loads.
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map((match) => match[1] ?? '')
  .find((source) => source.includes('umamiBeforeSend'));

type BeforeSend = (type: string, payload: Record<string, string>) => unknown;

describe('umamiBeforeSend', () => {
  const window: { umamiBeforeSend?: BeforeSend } = {};
  // No consent: the block only defines its functions and loads nothing.
  runInNewContext(script ?? '', { window, localStorage: { getItem: () => null } });

  it('drops the Mail-Eingang confirm token from url and referrer', () => {
    expect(
      window.umamiBeforeSend?.('event', {
        url: 'https://x.example.org/mail-eingang?bestaetigen=Ab3_-xyz&a=1',
        referrer: '/login?redirectTo=%2Fmail-eingang%3Fbestaetigen%3DAb3_-xyz',
      })
    ).toEqual({
      url: 'https://x.example.org/mail-eingang?bestaetigen=&a=1',
      referrer: '/login?redirectTo=%2Fmail-eingang%3Fbestaetigen%3D',
    });
  });

  it('is the function the tracker is told to call', () => {
    expect(script).toContain("script.setAttribute('data-before-send', 'umamiBeforeSend')");
  });
});
