import { expect, it } from 'vitest';

import { redactLinkTokens } from './redactLinkTokens.js';

it('drops the token of a poll from paths and referrers, and nothing else', () => {
  const token = 'a1'.repeat(16);
  expect(
    redactLinkTokens(
      `"PUT /api/schedule-polls/shared/${token}/answer" 429 "https://gruenerator.eu/termine/${token}?teilen=1"`
    )
  ).toBe(
    '"PUT /api/schedule-polls/shared/[token]/answer" 429 "https://gruenerator.eu/termine/[token]?teilen=1"'
  );
  expect(redactLinkTokens(`/api/share/${token}`)).toBe(`/api/share/${token}`);
});

it('drops the token of a calendar feed however the path is written', () => {
  const token = 'Ab3_-'.repeat(8) + 'xyz';
  expect(redactLinkTokens(`GET /API/Calendar/Feed/${token}.ics`)).toBe(
    'GET /API/Calendar/Feed/[token].ics'
  );
});

it.each([
  ['/mail-eingang?bestaetigen=Ab3_-xyz&a=1', '/mail-eingang?bestaetigen=[token]&a=1'],
  ['to=%2Fmail-eingang%3Fbestaetigen%3DAb3_-xyz', 'to=%2Fmail-eingang%3Fbestaetigen%3D[token]'],
  [
    'to=%252Fmail-eingang%253Fbestaetigen%253DAb3_-xyz',
    'to=%252Fmail-eingang%253Fbestaetigen%253D[token]',
  ],
])('drops the confirm token of a Mail-Eingang link: %s', (text, redacted) => {
  expect(redactLinkTokens(text)).toBe(redacted);
});
