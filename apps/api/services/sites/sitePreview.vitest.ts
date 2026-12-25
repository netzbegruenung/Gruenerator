import { createHmac } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

const envMock = { SESSION_SECRET: 'session-secret' as string | undefined };
vi.mock('../../config/env.js', () => ({ env: envMock }));
// The loader's collaborators; only the token functions run here.
vi.mock('../../database/services/PostgresService.js', () => ({ getPostgresInstance: vi.fn() }));
vi.mock('./siteDraftDoc.js', () => ({ readSiteDraft: vi.fn() }));
vi.mock('./publishLocale.js', () => ({ resolvePublishLocale: vi.fn() }));

const {
  SITE_PREVIEW_PATH,
  SITE_PREVIEW_TOKEN_TTL_MS,
  signSitePreviewToken,
  sitePreviewUrl,
  verifySitePreviewToken,
} = await import('./sitePreview.js');

/** A token as someone holding a given key could build it. */
function forge(secret: string, claims: Record<string, unknown>): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${payload}.${createHmac('sha256', secret).update(payload).digest('base64url')}`;
}

describe('site preview token', () => {
  it('round-trips the site', () => {
    const token = signSitePreviewToken('site-1') ?? '';
    expect(verifySitePreviewToken(token)).toBe('site-1');
  });

  it('rejects a token for another site, a tampered one and one signed with the bare session secret', () => {
    const token = signSitePreviewToken('site-1') ?? '';
    const [, sig] = token.split('.');
    const other = Buffer.from(
      JSON.stringify({ siteId: 'site-2', expiresAt: Date.now() + 1000 })
    ).toString('base64url');
    expect(verifySitePreviewToken(`${other}.${sig}`)).toBeNull();
    expect(verifySitePreviewToken(`${token}x`)).toBeNull();
    expect(
      verifySitePreviewToken(
        forge('session-secret', { siteId: 'site-1', expiresAt: Date.now() + 1000 })
      )
    ).toBeNull();
  });

  it('expires, and refuses a lifetime longer than it would mint', () => {
    const now = Date.now();
    const token = signSitePreviewToken('site-1', now) ?? '';
    expect(verifySitePreviewToken(token, now + SITE_PREVIEW_TOKEN_TTL_MS + 1)).toBeNull();
    const key = createHmac('sha256', 'session-secret')
      .update('gruenerator:site-preview-token')
      .digest('base64url');
    const long = forge(key, { siteId: 'site-1', expiresAt: now + 10 * SITE_PREVIEW_TOKEN_TTL_MS });
    expect(verifySitePreviewToken(long, now)).toBeNull();
  });

  it('builds the address on the Sites host, and none without host or secret', () => {
    expect(sitePreviewUrl('https://grsites.de', 'site-1')).toMatch(
      new RegExp(`^https://grsites\\.de${SITE_PREVIEW_PATH}/[\\w-]+\\.[\\w-]+$`)
    );
    expect(sitePreviewUrl(null, 'site-1')).toBeNull();
    envMock.SESSION_SECRET = undefined;
    expect(sitePreviewUrl('https://grsites.de', 'site-1')).toBeNull();
    envMock.SESSION_SECRET = 'session-secret';
  });
});
