import { beforeEach, describe, expect, it, vi } from 'vitest';

const isUserSitesEntitled = vi.hoisted(() => vi.fn<(userId: string) => Promise<boolean>>());
vi.mock('../../services/user/sitesEntitlement.js', () => ({ isUserSitesEntitled }));
const hasEarlyAccess = vi.hoisted(() =>
  vi.fn<(userId: string, feature: string) => Promise<boolean>>()
);
vi.mock('../../services/earlyAccess/earlyAccess.js', () => ({ hasEarlyAccess }));

import { workplaceContractRouter } from './workplaceContractRouter.js';

beforeEach(() => {
  isUserSitesEntitled.mockReset().mockResolvedValue(false);
  hasEarlyAccess.mockReset().mockResolvedValue(false);
});

async function manifestFor(user: { id: string; is_admin?: boolean }) {
  const res = await workplaceContractRouter.getManifest({ req: { user } } as never);
  if (res.status !== 200) throw new Error(`unexpected ${res.status}`);
  return res.body;
}

describe('GET /api/workplace', () => {
  it('shows KI-Schnitt to instance admins and unlocked accounts alone', async () => {
    const ids = async (is_admin: boolean) =>
      (await manifestFor({ id: 'u1', is_admin })).tiles.map((t) => t.id);
    expect(await ids(false)).not.toContain('ki-schnitt');
    expect(await ids(true)).toContain('ki-schnitt');
    hasEarlyAccess.mockImplementation((_, feature) =>
      Promise.resolve(feature === 'studio-ki-schnitt')
    );
    expect(await ids(false)).toContain('ki-schnitt');
    hasEarlyAccess.mockRejectedValue(new Error('db down'));
    expect(await ids(false)).not.toContain('ki-schnitt');
  });

  it('shows the Website tile only with the Sites unlock, and the rest without an answer', async () => {
    const ids = async () => (await manifestFor({ id: 'u1' })).tiles.map((t) => t.id);
    expect(await ids()).not.toContain('website');
    isUserSitesEntitled.mockResolvedValue(true);
    expect(await ids()).toContain('website');
    isUserSitesEntitled.mockRejectedValue(new Error('db down'));
    const without = await ids();
    expect(without).toContain('dokument');
    expect(without).not.toContain('website');
  });

  it('marks as embeddable exactly the pages the WebView handoff allows', async () => {
    const byId = new Map(
      (await manifestFor({ id: 'u1', is_admin: true })).tiles.map((t) => [t.id, t])
    );
    // `/studio/sharepic/neu` is on the allowlist, the query string does not matter.
    expect(byId.get('sharepic')?.embeddable).toBe(true);
    expect(byId.get('ki-schnitt')?.embeddable).toBe(true);
    // The app opens the Sticker-Creator's web page too (`/studio/sticker/neu`).
    expect(byId.get('sticker')?.embeddable).toBe(true);
    // Action tiles have no page.
    expect(byId.get('dokument')).toMatchObject({ href: null, embeddable: false });
  });
});
