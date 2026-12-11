import { createHmac } from 'crypto';

import { describe, expect, it, vi } from 'vitest';

const envMock = {
  CANVAS_RENDER_ASSET_SECRET: 'asset-secret' as string | undefined,
  CANVAS_RENDER_TOKEN: 'service-token' as string | undefined,
  SESSION_SECRET: 'session-secret' as string | undefined,
};
vi.mock('../../config/env.js', () => ({ env: envMock }));

const {
  RENDER_ASSET_TOKEN_TTL_MS,
  isRenderAssetRequest,
  isRenderServiceAssetRequest,
  signRenderAssetToken,
  verifyRenderAssetToken,
} = await import('./assetToken.js');

/** Ein Token, wie es jemand mit einem bestimmten Geheimnis selbst bauen könnte. */
function forge(secret: string, claims: Record<string, unknown>): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${payload}.${createHmac('sha256', secret).update(payload).digest('base64url')}`;
}

describe('render asset token', () => {
  it('round-trips the user', () => {
    const token = signRenderAssetToken('user-1');
    expect(token).not.toBeNull();
    expect(verifyRenderAssetToken(token ?? '')).toBe('user-1');
  });

  it('rejects tampered, foreign and expired tokens', () => {
    const token = signRenderAssetToken('user-1') ?? '';
    const [, sig] = token.split('.');
    const other = Buffer.from(
      JSON.stringify({ userId: 'user-2', expiresAt: Date.now() + 1000 })
    ).toString('base64url');
    expect(verifyRenderAssetToken(`${other}.${sig}`)).toBeNull();
    expect(verifyRenderAssetToken(`${token}x`)).toBeNull();
    expect(verifyRenderAssetToken('garbage')).toBeNull();
    expect(verifyRenderAssetToken('')).toBeNull();

    // Mit dem Dienst-Token signiert: wer den Container übernimmt, bekommt keine Person.
    const now = Date.now();
    expect(
      verifyRenderAssetToken(forge('service-token', { userId: 'user-1', expiresAt: now + 1000 }))
    ).toBeNull();

    const issued = signRenderAssetToken('user-1', now) ?? '';
    expect(verifyRenderAssetToken(issued, now + RENDER_ASSET_TOKEN_TTL_MS + 1)).toBeNull();
  });

  it('rejects a self-issued token that lives longer than the TTL', () => {
    const now = Date.now();
    const longLived = forge('asset-secret', { userId: 'user-1', expiresAt: now + 60 * 60 * 1000 });
    expect(verifyRenderAssetToken(longLived, now)).toBeNull();
  });

  it('derives its key from SESSION_SECRET when no own secret is set', () => {
    envMock.CANVAS_RENDER_ASSET_SECRET = undefined;
    const token = signRenderAssetToken('user-1') ?? '';
    expect(verifyRenderAssetToken(token)).toBe('user-1');
    // Not the session secret itself, and not something the service could sign.
    const now = Date.now();
    expect(
      verifyRenderAssetToken(forge('session-secret', { userId: 'user-1', expiresAt: now + 1000 }))
    ).toBeNull();
    // Rotating the session secret invalidates outstanding tokens.
    envMock.SESSION_SECRET = 'rotated';
    expect(verifyRenderAssetToken(token)).toBeNull();
    envMock.SESSION_SECRET = 'session-secret';
    envMock.CANVAS_RENDER_ASSET_SECRET = 'asset-secret';
  });

  it('is off when no API-only key is available', () => {
    envMock.CANVAS_RENDER_ASSET_SECRET = 'service-token';
    expect(signRenderAssetToken('user-1')).toBeNull();
    envMock.CANVAS_RENDER_ASSET_SECRET = undefined;
    envMock.SESSION_SECRET = undefined;
    expect(signRenderAssetToken('user-1')).toBeNull();
    envMock.SESSION_SECRET = 'service-token';
    expect(signRenderAssetToken('user-1')).toBeNull();
    envMock.SESSION_SECRET = 'session-secret';
    envMock.CANVAS_RENDER_ASSET_SECRET = 'asset-secret';
  });
});

describe('isRenderAssetRequest', () => {
  it('opens only image and font reads', () => {
    expect(isRenderAssetRequest('GET', '/api/image-picker/stock-image/a.jpg')).toBe(true);
    expect(isRenderAssetRequest('HEAD', '/api/fonts/GrueneType.woff2')).toBe(true);
    expect(isRenderAssetRequest('POST', '/api/media/upload')).toBe(false);
    expect(isRenderAssetRequest('DELETE', '/api/media/x')).toBe(false);
    expect(isRenderAssetRequest('GET', '/api/auth/profile')).toBe(false);
    expect(isRenderAssetRequest('GET', '/api/chat-service/threads')).toBe(false);
    expect(isRenderAssetRequest('GET', '/api/media/../auth/profile')).toBe(false);
  });
});

describe('isRenderServiceAssetRequest', () => {
  it('lets only the service token through, and only on asset reads', () => {
    const font = '/api/fonts/GrueneType.woff2?v=1';
    expect(isRenderServiceAssetRequest('GET', font, 'service-token')).toBe(true);
    expect(isRenderServiceAssetRequest('POST', font, 'service-token')).toBe(false);
    expect(isRenderServiceAssetRequest('GET', '/api/auth/profile', 'service-token')).toBe(false);
    expect(isRenderServiceAssetRequest('GET', font, 'service-tokem')).toBe(false);
    expect(isRenderServiceAssetRequest('GET', font, 'asset-secret')).toBe(false);
    expect(isRenderServiceAssetRequest('GET', font, undefined)).toBe(false);
    expect(isRenderServiceAssetRequest('GET', font, ['service-token'])).toBe(false);
    envMock.CANVAS_RENDER_TOKEN = undefined;
    expect(isRenderServiceAssetRequest('GET', font, 'service-token')).toBe(false);
    envMock.CANVAS_RENDER_TOKEN = 'service-token';
  });
});
