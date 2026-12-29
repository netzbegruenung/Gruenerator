/**
 * Die Schreibstellen dieses Routers sind die Freischaltung von „Panda" und die
 * Admin-Vergabe. Was nicht still falsch werden darf: das Admin-Gatter (sonst
 * schaltet sich jede angemeldete Person selbst frei), die Herleitung des
 * wirksamen Werts aus Entscheidung und Instanz-Standard, und dass niemand sich
 * selbst aussperrt.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const requireInstanceAdmin = vi.fn();
const query = vi.fn();
const refreshSessionUserSnapshot = vi.fn();
const closeCollabRooms = vi.fn();

vi.mock('../../services/collab/hocuspocusInternal.js', () => ({
  closeCollabRooms,
  hocuspocusInternal: vi.fn(),
  hocuspocusInternalOrNull: vi.fn(),
}));
vi.mock('../../utils/adminAuthz.js', () => ({ requireInstanceAdmin }));
vi.mock('../../utils/betterAuthSessionUser.js', () => ({ refreshSessionUserSnapshot }));
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));

const req = { user: { id: 'admin-1', email: 'admin@example.org' } } as never;
const USER_ID = '6f1c1d1e-8f3a-4c2b-9a51-2b7f0c4d9e10';

function row(panda_enabled: boolean | null, sites_unlocked: boolean | null = null) {
  return {
    id: USER_ID,
    email: 'person@example.org',
    display_name: 'Person',
    is_admin: false,
    last_login: null,
    created_at: '2026-09-01T00:00:00.000Z',
    panda_enabled,
    sites_unlocked,
  };
}

async function loadRouter() {
  const mod = await import('./instanceAdminOverviewContractRouter.js');
  return mod.instanceAdminOverviewContractRouter;
}

// The first import pulls the whole contracts graph; on a busy CI runner that
// alone ran past the 5 s test timeout of whichever test came first.
beforeAll(async () => {
  await loadRouter();
}, 30_000);

beforeEach(() => {
  requireInstanceAdmin.mockReset().mockResolvedValue(true);
  query.mockReset();
  refreshSessionUserSnapshot.mockReset().mockResolvedValue(undefined);
  closeCollabRooms.mockReset().mockResolvedValue(undefined);
});

describe('instanceAdminOverviewContract.setUserPanda', () => {
  it('weist ohne Instanz-Admin mit 403 ab und schreibt nichts', async () => {
    requireInstanceAdmin.mockResolvedValue(false);
    const router = await loadRouter();
    const res = await router.setUserPanda({
      req,
      params: { userId: USER_ID },
      body: { enabled: true },
    } as never);

    expect(res.status).toBe(403);
    expect(query).not.toHaveBeenCalled();
  });

  it('schreibt die Entscheidung und meldet sie als wirksam zurück', async () => {
    query.mockResolvedValue([row(true)]);
    const router = await loadRouter();
    const res = await router.setUserPanda({
      req,
      params: { userId: USER_ID },
      body: { enabled: true },
    } as never);

    expect(query).toHaveBeenCalledWith(expect.stringContaining('SET panda_enabled = $1'), [
      true,
      USER_ID,
    ]);
    expect(res).toMatchObject({
      status: 200,
      body: { data: { id: USER_ID, pandaEnabled: true, pandaEffective: true } },
    });
  });

  it('meldet 404 für eine unbekannte Person', async () => {
    query.mockResolvedValue([]);
    const router = await loadRouter();
    const res = await router.setUserPanda({
      req,
      params: { userId: USER_ID },
      body: { enabled: false },
    } as never);

    expect(res.status).toBe(404);
  });
});

describe('instanceAdminOverviewContract.setUserSites', () => {
  it('weist ohne Instanz-Admin mit 403 ab und schreibt nichts', async () => {
    requireInstanceAdmin.mockResolvedValue(false);
    const router = await loadRouter();
    const res = await router.setUserSites({
      req,
      params: { userId: USER_ID },
      body: { enabled: true },
    } as never);

    expect(res.status).toBe(403);
    expect(query).not.toHaveBeenCalled();
  });

  it('schreibt die Freischaltung und meldet sie zurück', async () => {
    query.mockResolvedValue([row(null, true)]);
    const router = await loadRouter();
    const res = await router.setUserSites({
      req,
      params: { userId: USER_ID },
      body: { enabled: true },
    } as never);

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE profiles SET sites_unlocked = $1 WHERE id = $2::uuid'),
      [true, USER_ID, 'admin-1']
    );
    expect(res).toMatchObject({
      status: 200,
      body: { data: { id: USER_ID, sitesUnlocked: true } },
    });
    expect(closeCollabRooms).not.toHaveBeenCalled();
  });

  it('closes the rooms of all live sites on revoke', async () => {
    query.mockImplementation(async (sql: string) =>
      sql.startsWith('SELECT id FROM user_sites')
        ? [
            { id: 'ABCDEF12-0000-4000-8000-000000000001' },
            { id: 'ABCDEF12-0000-4000-8000-000000000002' },
          ]
        : // No article docs behind these sites.
          sql.includes('FROM site_posts')
          ? []
          : [row(null, false)]
    );
    const router = await loadRouter();
    await router.setUserSites({
      req,
      params: { userId: USER_ID },
      body: { enabled: false },
    } as never);

    expect(query).toHaveBeenCalledWith(
      expect.stringMatching(/user_id = \$1 AND deleted_at IS NULL/),
      [USER_ID]
    );
    expect(closeCollabRooms).toHaveBeenCalledWith([
      'site-abcdef12-0000-4000-8000-000000000001',
      'site-abcdef12-0000-4000-8000-000000000002',
    ]);
  });
});

describe('instanceAdminOverviewContract.listUsers', () => {
  it('zeigt ohne Entscheidung den Instanz-Standard (hier: production, aus)', async () => {
    query.mockResolvedValue([row(null)]);
    const router = await loadRouter();
    const res = await router.listUsers({ req, query: {} } as never);

    expect(res).toMatchObject({
      status: 200,
      body: { data: [{ pandaEnabled: null, pandaEffective: false }] },
    });
  });
});

describe('instanceAdminOverviewContract.listUsers — Suche', () => {
  it('filtert E-Mail und Name als Teilstring, ohne Platzhalter aus der Eingabe', async () => {
    query.mockResolvedValue([]);
    const router = await loadRouter();
    await router.listUsers({ req, query: { q: '100%_bundestag.de' } } as never);

    expect(query).toHaveBeenCalledWith(expect.stringContaining('email ILIKE $2'), [
      1000,
      '%100\\%\\_bundestag.de%',
    ]);
  });

  it('lädt ohne Suchbegriff die ganze Liste', async () => {
    query.mockResolvedValue([]);
    const router = await loadRouter();
    await router.listUsers({ req, query: {} } as never);

    expect(query).toHaveBeenCalledWith(expect.not.stringContaining('ILIKE'), [1000]);
  });
});

describe('instanceAdminOverviewContract.setUserAdmin', () => {
  it('weist ohne Instanz-Admin mit 403 ab und schreibt nichts', async () => {
    requireInstanceAdmin.mockResolvedValue(false);
    const router = await loadRouter();
    const res = await router.setUserAdmin({
      req,
      params: { userId: USER_ID },
      body: { isAdmin: true },
    } as never);

    expect(res.status).toBe(403);
    expect(query).not.toHaveBeenCalled();
  });

  it('macht eine Person zur Admin', async () => {
    query.mockResolvedValue([{ ...row(null), is_admin: true }]);
    const router = await loadRouter();
    const res = await router.setUserAdmin({
      req,
      params: { userId: USER_ID },
      body: { isAdmin: true },
    } as never);

    expect(query).toHaveBeenCalledWith(expect.stringContaining('SET is_admin = $1'), [
      true,
      USER_ID,
    ]);
    expect(res).toMatchObject({ status: 200, body: { data: { id: USER_ID, isAdmin: true } } });
    // Sonst sieht die Person den Admin-Bereich erst nach dem nächsten Login.
    expect(refreshSessionUserSnapshot).toHaveBeenCalledWith(USER_ID);
  });

  it('lässt niemanden die eigenen Rechte entziehen', async () => {
    const router = await loadRouter();
    const res = await router.setUserAdmin({
      req,
      params: { userId: 'admin-1' },
      body: { isAdmin: false },
    } as never);

    expect(res.status).toBe(409);
    expect(query).not.toHaveBeenCalled();
    expect(refreshSessionUserSnapshot).not.toHaveBeenCalled();
  });

  it('meldet 404 für eine unbekannte Person', async () => {
    query.mockResolvedValue([]);
    const router = await loadRouter();
    const res = await router.setUserAdmin({
      req,
      params: { userId: USER_ID },
      body: { isAdmin: true },
    } as never);

    expect(res.status).toBe(404);
  });
});
