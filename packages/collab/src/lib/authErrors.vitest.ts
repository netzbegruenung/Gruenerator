import { COLLAB_AUTH_FAILURE_CODES } from '@gruenerator/contracts';
import { describe, expect, it, vi } from 'vitest';

import { classifyAuthFailure, getAuthErrorMessage } from './authErrors';

describe('collab refusal codes', () => {
  it('a trashed document says so and drops its offline copy', () => {
    expect(getAuthErrorMessage('deleted')).toBe('Dieses Dokument wurde gelöscht.');
    expect(classifyAuthFailure('deleted')).toEqual({ durable: true, dropLocalCache: true });
  });

  it('a lost session keeps the offline copy', () => {
    expect(getAuthErrorMessage('session')).toMatch(/Sitzung/);
    expect(classifyAuthFailure('session')).toEqual({ durable: true, dropLocalCache: false });
  });

  it('a failed lookup is retried and shows nothing', () => {
    expect(getAuthErrorMessage('transient')).toBeNull();
    expect(classifyAuthFailure('transient')).toEqual({ durable: false, dropLocalCache: false });
  });

  it("reads an old server's permission-denied as denied", () => {
    expect(getAuthErrorMessage('permission-denied')).toBe(
      'Du hast keinen Zugriff mehr auf dieses Dokument.'
    );
    expect(classifyAuthFailure('permission-denied')).toEqual({
      durable: true,
      dropLocalCache: true,
    });
  });

  it('an unknown reason stays durable and keeps the cache', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(getAuthErrorMessage('something-new')).toBeNull();
    expect(classifyAuthFailure('something-new')).toEqual({ durable: true, dropLocalCache: false });
    warn.mockRestore();
  });

  it('every code is known', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const code of COLLAB_AUTH_FAILURE_CODES) getAuthErrorMessage(code);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
