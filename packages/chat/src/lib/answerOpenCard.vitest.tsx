/**
 * Typing while the turn waits on a card, against the real runtime and adapter:
 * the adapter refuses a new run there, which is how the message got lost.
 */
import {
  AssistantRuntimeProvider,
  useAui,
  useAuiEvent,
  useLocalRuntime,
} from '@assistant-ui/react';
import { act, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createGrueneratorModelAdapter } from '../runtime/GrueneratorModelAdapter';
import { useChatConfigStore } from '../stores/chatConfigStore';

import { answerOpenCard } from './answerOpenCard';

import type { GrueneratorAdapterConfig } from '../runtime/GrueneratorModelAdapter/types';

const THREAD_ID = 'e4d1c0aa-0000-4000-8000-000000000661';

type SseEvent = { event: string; data: unknown };
const sse = (events: SseEvent[]) =>
  events.map(({ event, data }) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join('');

const QUESTION: SseEvent[] = [
  {
    event: 'thinking_step',
    data: {
      stepId: 'ask',
      toolName: 'ask_human',
      title: 'Frage',
      status: 'in_progress',
      args: { question: 'Welcher Jour fixe?', options: ['09:00', '16:00'] },
    },
  },
  { event: 'interrupt', data: { interruptType: 'clarification', question: 'Welcher Jour fixe?' } },
  { event: 'done', data: { threadId: THREAD_ID, citations: [], interrupted: true } },
];
const APPROVAL: SseEvent[] = [
  {
    event: 'interrupt',
    data: {
      interruptType: 'tool_approval',
      approvalTurnId: 'turn-1',
      calls: [{ toolCallId: 'write', toolName: 'termin_anlegen', args: { titel: 'Vorstand' } }],
    },
  },
  { event: 'done', data: { threadId: THREAD_ID, citations: [], interrupted: true } },
];
const RESUMED: SseEvent[] = [
  { event: 'text_delta', data: { text: 'Weiter geht es.' } },
  { event: 'done', data: { threadId: THREAD_ID, citations: [] } },
];

async function mountWaiting(turn: SseEvent[]) {
  const fetchMock = vi.fn(
    async (url: string, _init?: RequestInit) =>
      new Response(sse(url.includes('resume') ? RESUMED : turn), { status: 200 })
  );
  const notify = vi.fn();
  useChatConfigStore.setState({ fetch: fetchMock as unknown as typeof fetch, notify });
  const config: GrueneratorAdapterConfig = {
    agentId: null,
    modelId: 'mistral-medium-2604',
    enabledTools: {} as GrueneratorAdapterConfig['enabledTools'],
    threadId: THREAD_ID,
  };
  const adapter = createGrueneratorModelAdapter(() => config, {});
  const origins: string[] = [];
  const box: { aui: ReturnType<typeof useAui> | null } = { aui: null };
  function Probe() {
    box.aui = useAui();
    useAuiEvent('composer.textChange', (event) => origins.push(event.origin));
    return null;
  }
  function Harness() {
    const runtime = useLocalRuntime(adapter, { unstable_humanToolNames: ['ask_human'] });
    return (
      <AssistantRuntimeProvider runtime={runtime}>
        <Probe />
      </AssistantRuntimeProvider>
    );
  }
  render(<Harness />);
  const aui = box.aui!;
  await act(async () => {
    aui.composer.setText('Lösch den Jour fixe');
    aui.composer.send();
  });
  await waitFor(() =>
    expect(aui.thread.getState().messages.at(-1)?.status?.type).toBe('requires-action')
  );
  const type = (text: string) =>
    act(async () => {
      aui.composer.setText(text);
    });
  const answer = async () => {
    let taken = false;
    await act(async () => {
      taken = answerOpenCard(aui);
    });
    return taken;
  };
  const resumed = () =>
    fetchMock.mock.calls
      .filter(([url]) => url.includes('resume'))
      .map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>);
  return { aui, type, answer, resumed, notify, origins };
}

afterEach(() => {
  useChatConfigStore.setState({ notify: undefined });
});

describe('answerOpenCard', () => {
  it('answers the open question with the typed text', async () => {
    const { aui, type, answer, resumed, origins } = await mountWaiting(QUESTION);
    await type('den um 9');

    expect(await answer()).toBe(true);

    await waitFor(() =>
      expect(resumed()).toEqual([expect.objectContaining({ resume: 'den um 9' })])
    );
    expect(aui.composer.getState().text).toBe('');
    // As a sent text, so the draft stored for the thread goes too.
    await waitFor(() => expect(origins.at(-1)).toBe('send'));
    // One bubble, continued: no message of its own that a reload would drop.
    expect(aui.thread.getState().messages).toHaveLength(2);
    await waitFor(() => expect(answerOpenCard(aui)).toBe(false));
  });

  it('turns text at an approval into a rejection with a reason, never a consent', async () => {
    const { type, answer, resumed } = await mountWaiting(APPROVAL);
    await type('ja, aber um 20 Uhr');

    expect(await answer()).toBe(true);

    await waitFor(() =>
      expect(resumed()[0]?.toolApprovals).toEqual([
        {
          toolCallId: 'write',
          approved: false,
          optionId: 'reject-once',
          reason: 'ja, aber um 20 Uhr',
        },
      ])
    );
  });

  it('keeps a draft the card cannot carry', async () => {
    const { aui, type, answer, resumed, notify } = await mountWaiting(APPROVAL);
    const long = 'x'.repeat(501);
    await type(long);

    expect(await answer()).toBe(true);

    expect(aui.composer.getState().text).toBe(long);
    expect(notify).toHaveBeenCalled();
    expect(resumed()).toHaveLength(0);
  });
});
