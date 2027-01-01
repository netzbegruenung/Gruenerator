import { beforeEach, describe, expect, it, vi } from 'vitest';

const listOwnThreads = vi.fn();
const readOwnThread = vi.fn();
const createThread = vi.fn();
const sendUserMessage = vi.fn();
const setOwnThreadStatus = vi.fn();
const countUnreadReplies = vi.fn();
const ownAttachment = vi.fn();
class InvalidScreenshotError extends Error {}

vi.mock('../../services/support/supportService.js', () => ({
  listOwnThreads,
  readOwnThread,
  createThread,
  sendUserMessage,
  setOwnThreadStatus,
  countUnreadReplies,
  ownAttachment,
  InvalidScreenshotError,
  toDataUrl: (att: { mime: string; data: Buffer }) =>
    `data:${att.mime};base64,${att.data.toString('base64')}`,
}));

const req = {
  user: { id: 'user-1', email: 'eva@example.org', display_name: 'Eva' },
} as never;
const params = { id: '7d3c3a2e-6c1e-4a0f-9a62-1f3b4e1c9d11' };

async function loadRouter() {
  const mod = await import('./supportContractRouter.js');
  return mod.supportContractRouter;
}

beforeEach(() => {
  listOwnThreads.mockReset().mockResolvedValue([]);
  readOwnThread.mockReset().mockResolvedValue(null);
  createThread.mockReset();
  sendUserMessage.mockReset().mockResolvedValue(null);
  setOwnThreadStatus.mockReset().mockResolvedValue(null);
  countUnreadReplies.mockReset().mockResolvedValue(0);
  ownAttachment.mockReset().mockResolvedValue(null);
});

describe('supportContractRouter', () => {
  it('lists only the signed-in person’s own threads', async () => {
    const router = await loadRouter();
    expect(await router.threads({ req } as never)).toEqual({
      status: 200,
      body: { threads: [] },
    });
    expect(listOwnThreads).toHaveBeenCalledWith('user-1');
  });

  it('opens a thread as the signed-in person with their display name', async () => {
    const created = { thread: { id: 't-1' }, message: { id: 'm-1' } };
    createThread.mockResolvedValue(created);
    const router = await loadRouter();
    const body = { message: 'Hallo', pageContext: null, screenshot: null };
    expect(await router.create({ req, body } as never)).toEqual({ status: 200, body: created });
    expect(createThread).toHaveBeenCalledWith({ id: 'user-1', name: 'Eva' }, body);
  });

  it('answers 400 with a sentence for the person when the screenshot is rejected', async () => {
    createThread.mockRejectedValue(new InvalidScreenshotError());
    sendUserMessage.mockRejectedValue(new InvalidScreenshotError());
    const router = await loadRouter();
    const body = { message: 'Hallo', screenshot: 'data:text/html;base64,AA==' };
    const created = await router.create({ req, body } as never);
    const sent = await router.send({ req, params, body } as never);
    expect(created.status).toBe(400);
    expect(sent.status).toBe(400);
    expect(created.body).toMatchObject({ message: expect.stringContaining('Screenshot') });
  });

  // Every lookup is scoped to the person in the service; a foreign id is a miss.
  it('answers 404 for a thread or attachment outside the own threads', async () => {
    const router = await loadRouter();
    const body = { message: 'Hallo' };
    expect((await router.thread({ req, params } as never)).status).toBe(404);
    expect((await router.send({ req, params, body } as never)).status).toBe(404);
    expect(
      (await router.setStatus({ req, params, body: { status: 'resolved' } } as never)).status
    ).toBe(404);
    expect((await router.attachment({ req, params } as never)).status).toBe(404);
    expect(readOwnThread).toHaveBeenCalledWith('user-1', params.id);
    expect(sendUserMessage).toHaveBeenCalledWith({ id: 'user-1', name: 'Eva' }, params.id, body);
    expect(setOwnThreadStatus).toHaveBeenCalledWith('user-1', params.id, 'resolved');
    expect(ownAttachment).toHaveBeenCalledWith('user-1', params.id);
  });

  it('returns the own screenshot as a data URL', async () => {
    ownAttachment.mockResolvedValue({ mime: 'image/jpeg', data: Buffer.from('abc') });
    const router = await loadRouter();
    expect(await router.attachment({ req, params } as never)).toEqual({
      status: 200,
      body: { dataUrl: 'data:image/jpeg;base64,YWJj' },
    });
  });
});
