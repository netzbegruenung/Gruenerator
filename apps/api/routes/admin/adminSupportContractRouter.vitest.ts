import { beforeEach, describe, expect, it, vi } from 'vitest';

const requireInstanceAdmin = vi.fn();
const listThreads = vi.fn();
const countUnansweredThreads = vi.fn();
const readThreadAsAdmin = vi.fn();
const replyAsAdmin = vi.fn();
const setThreadStatusAsAdmin = vi.fn();
const anyAttachment = vi.fn();

vi.mock('../../utils/adminAuthz.js', () => ({ requireInstanceAdmin }));
vi.mock('../../services/support/supportService.js', () => ({
  listThreads,
  countUnansweredThreads,
  readThreadAsAdmin,
  replyAsAdmin,
  setThreadStatusAsAdmin,
  anyAttachment,
  toDataUrl: (att: { mime: string; data: Buffer }) =>
    `data:${att.mime};base64,${att.data.toString('base64')}`,
}));

const req = {
  user: { id: 'admin-1', email: 'admin@example.org', display_name: 'Ada' },
} as never;
const params = { id: '7d3c3a2e-6c1e-4a0f-9a62-1f3b4e1c9d11' };

async function loadRouter() {
  const mod = await import('./adminSupportContractRouter.js');
  return mod.adminSupportContractRouter;
}

beforeEach(() => {
  requireInstanceAdmin.mockReset().mockResolvedValue(true);
  listThreads.mockReset().mockResolvedValue([]);
  countUnansweredThreads.mockReset().mockResolvedValue(3);
  readThreadAsAdmin.mockReset().mockResolvedValue(null);
  replyAsAdmin.mockReset().mockResolvedValue(null);
  setThreadStatusAsAdmin.mockReset().mockResolvedValue(null);
  anyAttachment.mockReset().mockResolvedValue(null);
});

describe('adminSupportContractRouter', () => {
  it('refuses every route to non-admins before touching a thread', async () => {
    requireInstanceAdmin.mockResolvedValue(false);
    const router = await loadRouter();
    const results = await Promise.all([
      router.list({ req, query: { status: 'open' } } as never),
      router.thread({ req, params } as never),
      router.reply({ req, params, body: { message: 'Hallo' } } as never),
      router.setStatus({ req, params, body: { status: 'resolved' } } as never),
      router.stats({ req } as never),
      router.attachment({ req, params } as never),
    ]);
    for (const res of results) expect(res.status).toBe(403);
    expect(requireInstanceAdmin).toHaveBeenCalledWith('admin-1', 'admin@example.org');
    for (const fn of [
      listThreads,
      readThreadAsAdmin,
      replyAsAdmin,
      setThreadStatusAsAdmin,
      countUnansweredThreads,
      anyAttachment,
    ]) {
      expect(fn).not.toHaveBeenCalled();
    }
  });

  it('lists threads of the requested status', async () => {
    const router = await loadRouter();
    await router.list({ req, query: { status: 'resolved' } } as never);
    expect(listThreads).toHaveBeenCalledWith('resolved');
  });

  it('answers 404 for a thread that does not exist', async () => {
    const router = await loadRouter();
    expect((await router.thread({ req, params } as never)).status).toBe(404);
    expect((await router.reply({ req, params, body: { message: 'Hi' } } as never)).status).toBe(
      404
    );
    expect(
      (await router.setStatus({ req, params, body: { status: 'open' } } as never)).status
    ).toBe(404);
    expect((await router.attachment({ req, params } as never)).status).toBe(404);
  });

  it('replies as the signed-in admin', async () => {
    const message = { id: 'm-1', role: 'admin', body: 'Hi' };
    replyAsAdmin.mockResolvedValue(message);
    const router = await loadRouter();
    expect(await router.reply({ req, params, body: { message: 'Hi' } } as never)).toEqual({
      status: 200,
      body: { message },
    });
    expect(replyAsAdmin).toHaveBeenCalledWith({ id: 'admin-1', name: 'Ada' }, params.id, 'Hi');
  });

  it('counts unanswered threads and answers 500 when the service throws', async () => {
    const router = await loadRouter();
    expect(await router.stats({ req } as never)).toEqual({
      status: 200,
      body: { unanswered: 3 },
    });
    countUnansweredThreads.mockRejectedValue(new Error('db down'));
    expect((await router.stats({ req } as never)).status).toBe(500);
  });
});
