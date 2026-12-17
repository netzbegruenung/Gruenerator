import { beforeEach, describe, expect, it, vi } from 'vitest';

const requireInstanceAdmin = vi.fn();
const listThreads = vi.fn();
const countUnansweredThreads = vi.fn();
const readThreadAsAdmin = vi.fn();
const replyAsAdmin = vi.fn();
const setThreadStatusAsAdmin = vi.fn();
const anyAttachment = vi.fn();
const createIssueForThread = vi.fn();
const draftIssueForThread = vi.fn();
const githubIssuesConfigured = vi.fn();

class GithubIssueError extends Error {
  constructor(
    message: string,
    readonly status: number | null
  ) {
    super(message);
  }
}
class SupportIssueDraftError extends Error {}

vi.mock('../../services/support/githubIssues.js', () => ({
  githubIssuesConfigured,
  GithubIssueError,
}));
vi.mock('../../services/support/supportIssueDraft.js', () => ({
  draftIssueForThread,
  SupportIssueDraftError,
}));

vi.mock('../../utils/adminAuthz.js', () => ({ requireInstanceAdmin }));
vi.mock('../../services/support/supportService.js', () => ({
  listThreads,
  countUnansweredThreads,
  readThreadAsAdmin,
  replyAsAdmin,
  setThreadStatusAsAdmin,
  anyAttachment,
  createIssueForThread,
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
  createIssueForThread.mockReset().mockResolvedValue({ kind: 'not_found' });
  draftIssueForThread.mockReset().mockResolvedValue(null);
  githubIssuesConfigured.mockReset().mockReturnValue(true);
});

const issueBody = { kind: 'bug', title: 'T', body: 'B', area: 'web' };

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
      router.issueDraft({ req, params } as never),
      router.createIssue({ req, params, body: issueBody } as never),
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
      draftIssueForThread,
      createIssueForThread,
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

  it('answers 503 for both issue routes without a GitHub token', async () => {
    githubIssuesConfigured.mockReturnValue(false);
    const router = await loadRouter();
    for (const res of [
      await router.issueDraft({ req, params } as never),
      await router.createIssue({ req, params, body: issueBody } as never),
    ]) {
      expect(res).toEqual({
        status: 503,
        body: { success: false, message: 'Die GitHub-Anbindung ist nicht eingerichtet.' },
      });
    }
    expect(draftIssueForThread).not.toHaveBeenCalled();
    expect(createIssueForThread).not.toHaveBeenCalled();
  });

  it('returns the draft and 404 for an unknown thread', async () => {
    const router = await loadRouter();
    expect((await router.issueDraft({ req, params } as never)).status).toBe(404);
    const draft = { kind: 'bug', title: 'T', body: 'B', area: 'web', reason: null };
    draftIssueForThread.mockResolvedValue(draft);
    expect(await router.issueDraft({ req, params } as never)).toEqual({ status: 200, body: draft });
  });

  it('answers 502 when the model cannot draft', async () => {
    draftIssueForThread.mockRejectedValue(new SupportIssueDraftError('no tool call'));
    const router = await loadRouter();
    expect(await router.issueDraft({ req, params } as never)).toEqual({
      status: 502,
      body: { success: false, message: 'Der Entwurf konnte nicht erstellt werden.' },
    });
  });

  it('creates the issue and maps exists and GitHub errors', async () => {
    const router = await loadRouter();
    const issue = { number: 9, url: 'https://github.com/netzbegruenung/Gruenerator/issues/9' };
    createIssueForThread.mockResolvedValue({ kind: 'created', issue });
    expect(await router.createIssue({ req, params, body: issueBody } as never)).toEqual({
      status: 200,
      body: issue,
    });
    expect(createIssueForThread).toHaveBeenCalledWith(params.id, issueBody);

    createIssueForThread.mockResolvedValue({ kind: 'exists' });
    expect(await router.createIssue({ req, params, body: issueBody } as never)).toEqual({
      status: 409,
      body: { success: false, message: 'Zu diesem Anliegen gibt es schon ein Issue.' },
    });

    createIssueForThread.mockRejectedValue(new GithubIssueError('nope', 422));
    expect(await router.createIssue({ req, params, body: issueBody } as never)).toEqual({
      status: 502,
      body: { success: false, message: 'GitHub hat das Issue abgelehnt (Status 422).' },
    });
  });
});
