/**
 * Gatter von `refresh`: nur Instanz-Admins dürfen einen vollen Monitor-Lauf anstossen.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const requireInstanceAdmin = vi.fn();
const refreshMonitor = vi.fn();

vi.mock('../../utils/adminAuthz.js', () => ({ requireInstanceAdmin }));
vi.mock('../../services/monitor/MonitorService.js', () => ({ refreshMonitor }));

const req = { user: { id: 'user-1', email: 'user@example.org' } } as never;

async function callRefresh() {
  const { monitorContractRouter } = await import('./monitorContractRouter.js');
  return monitorContractRouter.refresh({ req } as never);
}

beforeEach(() => {
  requireInstanceAdmin.mockReset();
  refreshMonitor.mockReset().mockResolvedValue({
    totalArticles: 7,
    topics: [{ articleCount: 2 }, { articleCount: 0 }],
  });
});

describe('monitorContract.refresh', () => {
  it('weist ohne Instanz-Admin mit 403 ab und startet keinen Lauf', async () => {
    requireInstanceAdmin.mockResolvedValue(false);
    const res = await callRefresh();
    expect(res.status).toBe(403);
    expect(refreshMonitor).not.toHaveBeenCalled();
  });

  it('startet den Lauf für Instanz-Admins', async () => {
    requireInstanceAdmin.mockResolvedValue(true);
    const res = await callRefresh();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, totalArticles: 7, activeTopics: 1 });
    expect(refreshMonitor).toHaveBeenCalledTimes(1);
  });
});
