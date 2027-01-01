import { describe, expect, it } from 'vitest';

import { streamErrorMessage } from './streamErrorMessage';

describe('streamErrorMessage on 429', () => {
  it('names the daily quota when the server says so', () => {
    const response = new Response(null, {
      status: 429,
      headers: { 'x-error-code': 'DAILY_LIMIT' },
    });
    expect(streamErrorMessage(null, response)).toContain('Tageskontingent');
  });

  it('keeps the rate limit text for any other 429', () => {
    const response = new Response(null, { status: 429 });
    expect(streamErrorMessage(null, response)).toContain('Anfragelimit');
  });
});
