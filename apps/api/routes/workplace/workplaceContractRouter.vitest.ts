import { describe, expect, it } from 'vitest';

import { workplaceContractRouter } from './workplaceContractRouter.js';

async function manifestFor(user: { id: string; is_admin?: boolean }) {
  const res = await workplaceContractRouter.getManifest({ req: { user } } as never);
  if (res.status !== 200) throw new Error(`unexpected ${res.status}`);
  return res.body;
}

describe('GET /api/workplace', () => {
  it('shows the admin-only KI-Schnitt to instance admins alone', async () => {
    const ids = async (is_admin: boolean) =>
      (await manifestFor({ id: 'u1', is_admin })).tiles.map((t) => t.id);
    expect(await ids(false)).not.toContain('ki-schnitt');
    expect(await ids(true)).toContain('ki-schnitt');
  });

  it('marks as embeddable exactly the pages the WebView handoff allows', async () => {
    const byId = new Map(
      (await manifestFor({ id: 'u1', is_admin: true })).tiles.map((t) => [t.id, t])
    );
    // `/studio/sharepic/neu` is on the allowlist, the query string does not matter.
    expect(byId.get('sharepic')?.embeddable).toBe(true);
    expect(byId.get('ki-schnitt')?.embeddable).toBe(true);
    // The Sticker-Creator opens natively in the app; its web page is not embeddable.
    expect(byId.get('sticker')?.embeddable).toBe(false);
    // Action tiles have no page.
    expect(byId.get('dokument')).toMatchObject({ href: null, embeddable: false });
  });
});
