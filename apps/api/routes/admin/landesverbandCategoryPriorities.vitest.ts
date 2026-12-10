/**
 * LV-Admins setzen Kategorie-Prioritäten nur für ihr eigenes LV und nur für
 * Kategorien, die im Notebook vorkommen.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authz = vi.hoisted(() => ({ requireLandesverbandAdmin: vi.fn() }));
vi.mock('../../utils/adminAuthz.js', () => authz);
vi.mock('../../utils/getAuthedUser.js', () => ({
  getAuthedUser: () => ({ id: 'user-1', email: 'a@gruene-berlin.de' }),
}));
const svc = vi.hoisted(() => ({
  listCategoryPriorities: vi.fn(),
  setCategoryPriority: vi.fn(),
}));
vi.mock('../../services/landesverband/categoryPriorities.js', () => svc);
vi.mock('../../database/services/PostgresService.js', () => ({ getPostgresInstance: vi.fn() }));

import { landesverbandAdminContractRouter } from './landesverbandAdminContractRouter.js';

type Res = { status: number; body: Record<string, unknown> };
const router = landesverbandAdminContractRouter as unknown as Record<
  string,
  (args: unknown) => Promise<Res>
>;

describe('category priorities (LV admin)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    svc.listCategoryPriorities.mockResolvedValue([
      { contentType: 'beschluss', documentCount: 412, priority: 'high' },
      { contentType: 'presse', documentCount: 2130, priority: 'normal' },
    ]);
  });

  it('PUT returns 403 for admin of another LV', async () => {
    authz.requireLandesverbandAdmin.mockResolvedValue(false);
    const res = await router.setCategoryPriority({
      req: {},
      params: { landesverbandId: 'hamburg', contentType: 'presse' },
      body: { priority: 'low' },
    });
    expect(res.status).toBe(403);
    expect(authz.requireLandesverbandAdmin).toHaveBeenCalledWith(
      'user-1',
      'hamburg',
      'a@gruene-berlin.de'
    );
    expect(svc.setCategoryPriority).not.toHaveBeenCalled();
  });

  it('PUT returns 400 for unknown contentType', async () => {
    authz.requireLandesverbandAdmin.mockResolvedValue(true);
    const res = await router.setCategoryPriority({
      req: {},
      params: { landesverbandId: 'berlin', contentType: 'erfunden' },
      body: { priority: 'high' },
    });
    expect(res.status).toBe(400);
    expect(svc.setCategoryPriority).not.toHaveBeenCalled();
  });

  it('PUT writes for the own LV', async () => {
    authz.requireLandesverbandAdmin.mockResolvedValue(true);
    const res = await router.setCategoryPriority({
      req: {},
      params: { landesverbandId: 'berlin', contentType: 'presse' },
      body: { priority: 'low' },
    });
    expect(res.status).toBe(200);
    expect(svc.setCategoryPriority).toHaveBeenCalledWith('berlin', 'presse', 'low', 'user-1');
  });

  it('GET lists categories with counts and stored priority', async () => {
    authz.requireLandesverbandAdmin.mockResolvedValue(true);
    const res = await router.listCategoryPriorities({
      req: {},
      params: { landesverbandId: 'berlin' },
    });
    expect(res.status).toBe(200);
    expect((res.body.data as { categories: unknown[] }).categories).toHaveLength(2);
    expect(svc.listCategoryPriorities).toHaveBeenCalledWith('berlin');
  });
});
