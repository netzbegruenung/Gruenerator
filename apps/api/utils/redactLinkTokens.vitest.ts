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
  ['/api/mail-inbox/messages/kuendigung-abc234', '/api/mail-inbox/messages/[mail]'],
  ['/API/Mail-Inbox/Messages/kuendigung-abc234/', '/API/Mail-Inbox/Messages/[mail]/'],
  [
    'https://x.example.org/mail-eingang/kuendigung-abc234',
    'https://x.example.org/mail-eingang/[mail]',
  ],
  ['"/mail-eingang/kuendigung-abc234?a=1" 404', '"/mail-eingang/[mail]?a=1" 404'],
  ['/Mail-Eingang/kuendigung-abc234#anhang', '/Mail-Eingang/[mail]#anhang'],
  ['/mail-eingang/k%C3%BCndigung%20heute-abc234/', '/mail-eingang/[mail]/'],
  ['?to=%2Fmail-eingang%2Fkuendigung-abc234&a=1', '?to=%2Fmail-eingang%2F[mail]&a=1'],
  ['/mail-eingang?bestaetigen=Ab3_-xyz&a=1', '/mail-eingang?bestaetigen=[token]&a=1'],
  ['to=%2Fmail-eingang%3Fbestaetigen%3DAb3_-xyz', 'to=%2Fmail-eingang%3Fbestaetigen%3D[token]'],
])('drops the subject and the confirm token of a Mail-Eingang link: %s', (text, redacted) => {
  expect(redactLinkTokens(text)).toBe(redacted);
});

it('keeps the list and the route pattern of the Mail-Eingang readable', () => {
  for (const text of [
    'GET /api/mail-inbox/messages?before=x',
    'GET /api/mail-inbox/messages/:ref',
  ]) {
    expect(redactLinkTokens(text)).toBe(text);
  }
});
