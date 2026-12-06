import { beforeEach, describe, expect, it, vi } from 'vitest';

const readOwnChat = vi.fn();
const countUnreadReplies = vi.fn();
const sendUserMessage = vi.fn();
const ownAttachment = vi.fn();

vi.mock('../../services/support/supportService.js', () => ({
  readOwnChat,
  countUnreadReplies,
  sendUserMessage,
  ownAttachment,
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
  readOwnChat.mockReset().mockResolvedValue([]);
  countUnreadReplies.mockReset().mockResolvedValue(0);
  sendUserMessage.mockReset();
  ownAttachment.mockReset().mockResolvedValue(null);
});

describe('supportContractRouter', () => {
  it('reads only the signed-in person’s own chat', async () => {
    const router = await loadRouter();
    expect(await router.messages({ req } as never)).toEqual({
      status: 200,
      body: { messages: [] },
    });
    expect(readOwnChat).toHaveBeenCalledWith('user-1');
  });

  it('sends as the signed-in person with their display name', async () => {
    const message = { id: 'm-1', role: 'user', body: 'Hallo' };
    sendUserMessage.mockResolvedValue(message);
    const router = await loadRouter();
    const body = { message: 'Hallo', pageContext: null, screenshot: null };
    expect(await router.send({ req, body } as never)).toEqual({ status: 200, body: { message } });
    expect(sendUserMessage).toHaveBeenCalledWith({ id: 'user-1', name: 'Eva' }, body);
  });

  // The attachment lookup is scoped to the person in the service; the router
  // must never fall back to an unscoped read.
  it('answers 404 for an attachment outside the own chat', async () => {
    const router = await loadRouter();
    expect((await router.attachment({ req, params } as never)).status).toBe(404);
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
