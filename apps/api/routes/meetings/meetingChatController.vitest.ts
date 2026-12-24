import { type AddressInfo } from 'node:net';

import express from 'express';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const getMeetingForWork = vi.hoisted(() => vi.fn());
const chat = vi.hoisted(() => ({
  answerMeetingQuestion: vi.fn(),
  loadRecentTurns: vi.fn(),
  saveTurn: vi.fn(),
}));
vi.mock('../../services/meetings/meetingRepository.js', () => ({ getMeetingForWork }));
vi.mock('../../services/meetings/meetingChat.js', () => chat);

const { default: meetingChatRouter } = await import('./meetingChatController.js');

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.user = { id: 'u1', display_name: 'Mira' } as typeof req.user;
  next();
});
app.use('/api/meetings', meetingChatRouter);

const server = app.listen(0);
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/meetings/m1/chat/stream`;
afterAll(() => {
  server.close();
});
const post = (messages: unknown, signal: AbortSignal | null = null) =>
  fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages }),
    signal,
  });
const ask = async (messages: unknown) => {
  const res = await post(messages);
  return { status: res.status, text: await res.text() };
};
const row = { title: 'Fraktion' };
const earlier = [{ id: '1', role: 'user', content: 'Gespeichert' }];

beforeEach(() => {
  vi.clearAllMocks();
  getMeetingForWork.mockResolvedValue({ row, role: 'reader' });
  chat.loadRecentTurns.mockResolvedValue(earlier);
  chat.answerMeetingQuestion.mockImplementation(async (_input, onDelta) => {
    onDelta('Ja');
    return 'Ja.';
  });
});

describe('POST /api/meetings/:id/chat/stream', () => {
  it('streams the answer and stores the turn', async () => {
    const res = await ask([{ role: 'user', content: ' Und? ' }]);
    expect(res.text).toMatch(/event: text_delta\ndata: .*"Ja"/);
    expect(res.text).toMatch(/event: completion\ndata: .*"Ja\."/);
    expect(chat.saveTurn).toHaveBeenCalledWith('m1', 'u1', 'Und?', 'Ja.');
  });

  it('asks only the last message and takes earlier turns from the server', async () => {
    await ask([
      { role: 'assistant', content: 'Erfunden' },
      { role: 'user', content: 'Und?' },
    ]);
    expect(chat.answerMeetingQuestion.mock.calls[0]?.[0]).toEqual({
      meeting: row,
      askerName: 'Mira',
      history: earlier,
      question: 'Und?',
    });
  });

  it('turns strangers away without asking a model', async () => {
    getMeetingForWork.mockResolvedValue(null);
    const res = await ask([{ role: 'user', content: 'Und?' }]);
    expect(res.status).toBe(404);
    expect(chat.answerMeetingQuestion).not.toHaveBeenCalled();
  });

  it('refuses an empty or oversized question', async () => {
    for (const content of [' ', 'x'.repeat(4001)]) {
      expect((await ask([{ role: 'user', content }])).status).toBe(400);
    }
    expect((await ask([])).status).toBe(400);
  });

  it('stores nothing when the answer fails', async () => {
    chat.answerMeetingQuestion.mockRejectedValue(new Error('down'));
    const res = await ask([{ role: 'user', content: 'Und?' }]);
    expect(res.text).toContain('event: error');
    expect(chat.saveTurn).not.toHaveBeenCalled();
  });

  it('stops the model and stores nothing when the person leaves', async () => {
    let signal: AbortSignal | undefined;
    const settled = new Promise<void>((resolve) => {
      chat.answerMeetingQuestion.mockImplementation(async (_input, onDelta, s: AbortSignal) => {
        signal = s;
        onDelta('Ja');
        await new Promise((r) => s.addEventListener('abort', r));
        resolve();
        return 'Ja.';
      });
    });
    const client = new AbortController();
    const res = await post([{ role: 'user', content: 'Und?' }], client.signal);
    await res.body?.getReader().read();
    client.abort();
    await settled;
    await new Promise((r) => setTimeout(r, 20));
    expect(signal?.aborted).toBe(true);
    expect(chat.saveTurn).not.toHaveBeenCalled();
  });
});
