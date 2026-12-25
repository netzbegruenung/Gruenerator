/**
 * Was hier leise falsch werden könnte: das Admin-Gatter fällt weg (dann rechnet
 * und veröffentlicht jede angemeldete Person die eingefrorenen Stories), oder
 * der Stand listet nur gespeicherte Stories (dann fällt ein Landesverband ohne
 * Story auf der Seite nicht mehr auf).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const requireInstanceAdmin = vi.fn();
const runWrappedCompute = vi.fn();
const listSnapshots = vi.fn();

vi.mock('../../utils/adminAuthz.js', () => ({ requireInstanceAdmin }));
vi.mock('../../services/wrapped/compute.js', () => ({ runWrappedCompute }));
vi.mock('../../services/wrapped/snapshotStore.js', () => ({
  PLATFORM_REF: 'platform',
  listSnapshots,
}));

const req = { user: { id: 'admin-1', email: 'admin@example.org' } } as never;

async function loadRouter() {
  const mod = await import('./adminWrappedContractRouter.js');
  return mod.adminWrappedContractRouter;
}

beforeEach(() => {
  requireInstanceAdmin.mockReset().mockResolvedValue(true);
  runWrappedCompute.mockReset();
  listSnapshots.mockReset().mockResolvedValue([
    {
      ref: 'hessen',
      payload: {},
      computedAt: new Date('2026-12-03T14:38:00.000Z'),
      publishedAt: null,
    },
  ]);
});

describe('Admin-Gatter', () => {
  it('weist Stand und Lauf ohne Instanz-Admin mit 403 ab, bevor gerechnet wird', async () => {
    requireInstanceAdmin.mockResolvedValue(false);
    const router = await loadRouter();

    const results = await Promise.all([
      router.getStatus({ req } as never),
      router.run({ req, body: { action: 'publish' } } as never),
    ]);

    expect(results.map((r) => r.status)).toEqual([403, 403]);
    expect(runWrappedCompute).not.toHaveBeenCalled();
    expect(listSnapshots).not.toHaveBeenCalled();
  });
});

describe('getStatus', () => {
  it('listet die Plattform und jeden Landesverband, auch ohne gespeicherte Story', async () => {
    const router = await loadRouter();
    const result = await router.getStatus({ req } as never);

    expect(result.status).toBe(200);
    if (result.status !== 200) return;
    expect(listSnapshots).toHaveBeenCalledWith('2026', { includeDrafts: true });
    expect(result.body.snapshots[0]).toEqual({
      ref: 'platform',
      name: 'Plattform',
      computedAt: null,
      publishedAt: null,
    });
    expect(result.body.snapshots.find((s) => s.ref === 'hessen')).toEqual({
      ref: 'hessen',
      name: 'Hessen',
      computedAt: '2026-12-03T14:38:00.000Z',
      publishedAt: null,
    });
    expect(result.body.snapshots.some((s) => s.ref === 'oesterreich')).toBe(true);
  });
});

describe('run', () => {
  it('reicht den Auftrag unverändert an den Lauf weiter', async () => {
    const response = { action: 'compute', edition: '2026', rows: [] };
    runWrappedCompute.mockResolvedValue(response);
    const router = await loadRouter();
    const body = { action: 'compute', lv: 'saarland', omit: ['saarland:persons'] };

    const result = await router.run({ req, body } as never);

    expect(runWrappedCompute).toHaveBeenCalledWith(body);
    expect(result).toEqual({ status: 200, body: response });
  });
});
