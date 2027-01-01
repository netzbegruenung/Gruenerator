import { afterEach, describe, expect, it, vi } from 'vitest';

import { type BotConfig } from './botConfig';
import { SIMPLER_PROMPT } from './botText';
import { createVisitorFetch } from './visitorFetch';

const config: BotConfig = {
  name: 'Frag Anna',
  greeting: '',
  suggestions: [],
  chatPath: '/bot/frag-anna-abc123',
  token: 'tok',
  hasContact: false,
  theme: 'light',
};

/** What the notebook adapter posts: the whole conversation as plain messages. */
const post = async (messages: { role: string; content: string }[]) => {
  const fetchMock = vi.fn(async () => new Response('', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  await createVisitorFetch({ ...config })(config.chatPath, {
    method: 'POST',
    body: JSON.stringify({ messages }),
  });
  const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
  return JSON.parse(init.body as string) as Record<string, unknown>;
};

afterEach(() => vi.unstubAllGlobals());

describe('createVisitorFetch', () => {
  it('sends the newest question with the turns before it', async () => {
    const body = await post([
      { role: 'user', content: 'Radwege?' },
      { role: 'assistant', content: 'Mehr Radwege.[1]' },
      { role: 'user', content: 'Und Busse?' },
    ]);
    expect(body).toEqual({
      question: 'Und Busse?',
      history: [{ question: 'Radwege?', answer: 'Mehr Radwege.[1]' }],
      simple: false,
      token: 'tok',
    });
  });

  it('„Einfacher erklären“ sends the question it refers to again, flagged simple', async () => {
    const body = await post([
      { role: 'user', content: 'Radwege?' },
      { role: 'assistant', content: 'Mehr Radwege.[1]' },
      { role: 'user', content: 'Was ist ein Wärmeplan?' },
      { role: 'assistant', content: 'Ein Plan der Kommune.[2]' },
      { role: 'user', content: SIMPLER_PROMPT },
      { role: 'assistant', content: 'Die Stadt plant, wie geheizt wird.[2]' },
      { role: 'user', content: SIMPLER_PROMPT },
    ]);
    expect(body).toMatchObject({
      question: 'Was ist ein Wärmeplan?',
      history: [{ question: 'Radwege?', answer: 'Mehr Radwege.[1]' }],
      simple: true,
    });
  });

  it('without an earlier question the words go out as they are', async () => {
    const body = await post([{ role: 'user', content: SIMPLER_PROMPT }]);
    expect(body).toMatchObject({ question: SIMPLER_PROMPT, simple: false });
  });
});
