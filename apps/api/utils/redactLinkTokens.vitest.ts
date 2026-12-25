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
