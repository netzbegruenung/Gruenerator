/** Only the person who was asked may answer, once, and only what the form asked for. */
import { type McpElicitation } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({
  find: vi.fn(),
  answer: vi.fn(),
}));
vi.mock('../../services/mcp/elicitationStore.js', () => ({ elicitationStore: store }));
vi.mock('./services/threadPersistenceService.js', async (orig) => ({
  ...((await orig()) as Record<string, unknown>),
  getUser: (req: { user?: { id: string } }) => req.user,
}));

const { chatGraphContractRouter } = await import('./chatGraphContractRouter.js');

const id = '7b1f5a53-6f0e-4b5e-9f5e-0f6f3f1f2a11';
const question: McpElicitation = {
  elicitationId: id,
  serverName: 'Demo',
  message: 'Wohin?',
  timeoutSeconds: 180,
  mode: 'form',
  fields: [{ name: 'ort', type: 'text', label: 'Ort', required: true }],
};

const answer = (userId: string | null, body: unknown) =>
  (
    chatGraphContractRouter.answerElicitation as unknown as (a: {
      req: unknown;
      params: { elicitationId: string };
      body: unknown;
    }) => Promise<{ status: number }>
  )({ req: userId ? { user: { id: userId } } : {}, params: { elicitationId: id }, body });

describe('answerElicitation', () => {
  beforeEach(() => {
    store.find
      .mockReset()
      .mockImplementation((userId: string) => Promise.resolve(userId === 'ada' ? question : null));
    store.answer.mockReset().mockResolvedValue(true);
  });

  it('hands over only the fields that were asked', async () => {
    const body = { action: 'accept', content: { ort: 'Kiel', extra: 'x' } };
    expect((await answer('ada', body)).status).toBe(204);
    expect(store.answer).toHaveBeenCalledWith(id, { action: 'accept', content: { ort: 'Kiel' } });
  });

  it('keeps the question open when the answer does not fit', async () => {
    expect((await answer('ada', { action: 'accept', content: {} })).status).toBe(400);
    expect(store.answer).not.toHaveBeenCalled();
  });

  it('drops content from a decline', async () => {
    await answer('ada', { action: 'decline', content: { ort: 'Kiel' } });
    expect(store.answer).toHaveBeenCalledWith(id, { action: 'decline', content: null });
  });

  it('answers everyone else, and a second answer, with 404', async () => {
    expect((await answer('bea', { action: 'decline' })).status).toBe(404);
    store.answer.mockResolvedValue(false);
    expect((await answer('ada', { action: 'decline' })).status).toBe(404);
    expect((await answer(null, { action: 'decline' })).status).toBe(401);
  });

  it('says so when the store is down', async () => {
    store.answer.mockRejectedValue(new Error('down'));
    expect((await answer('ada', { action: 'decline' })).status).toBe(503);
  });
});
