import { describe, expect, it } from 'vitest';

import { ChatStreamError, errorStatus } from '../../runtime/streamErrorMessage';

import { isNotRetryable } from './MessageErrorBanner';

describe('MessageErrorBanner retry gate', () => {
  it('hides the retry button for an explicit retryable:false (trashed thread)', () => {
    // Live 02.12.2026: „In dieser Unterhaltung kannst du nicht weiterschreiben …"
    // with „Erneut versuchen" below it — every click hit the same wall.
    const status = errorStatus(
      new ChatStreamError('In dieser Unterhaltung kannst du nicht weiterschreiben.', {
        code: 'invalid_request',
        retryable: false,
      })
    );
    expect(isNotRetryable(status)).toBe(true);
  });

  it('keeps it for retryable and for unknown errors', () => {
    expect(
      isNotRetryable(
        errorStatus(new ChatStreamError('weg', { code: 'stream_interrupted', retryable: true }))
      )
    ).toBe(false);
    expect(isNotRetryable(errorStatus(new ChatStreamError('irgendwas')))).toBe(false);
    expect(isNotRetryable(errorStatus(new TypeError('Failed to fetch')))).toBe(false);
    expect(isNotRetryable(undefined)).toBe(false);
  });
});
