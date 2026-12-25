/**
 * A message queued during a run asks the server to end that run after its
 * current step (#6914) — against the real assistant-ui runtime, because when
 * the queue advances and what it hands to the next run is the whole point.
 */
import {
  AssistantRuntimeProvider,
  useLocalRuntime,
  type AssistantRuntime,
  type ChatModelAdapter,
  type ChatModelRunOptions,
} from '@assistant-ui/react';
import { act, render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useQueueWrapUp } from './useQueueWrapUp';

const wrapUp = vi.hoisted(() => vi.fn<(streamId: string, requested: boolean) => void>());
vi.mock('../runtime/resumableStream', () => ({ setStreamWrapUp: wrapUp }));

/** Run n announces stream `s<n>` once told to and ends once told to. */
function mount() {
  const runs: Array<{ options: ChatModelRunOptions; announce: () => void; end: () => void }> = [];
  const adapter: ChatModelAdapter = {
    async *run(options) {
      const n = runs.length + 1;
      let announce!: () => void;
      let end!: () => void;
      const announced = new Promise<void>((resolve) => (announce = resolve));
      const ended = new Promise<void>((resolve) => (end = resolve));
      // Snapshot: the runtime hands over its live message list.
      runs.push({ options: { ...options, messages: [...options.messages] }, announce, end });
      await announced;
      yield { metadata: { custom: { streamId: `s${n}` } } };
      await ended;
      yield { content: [{ type: 'text', text: `Antwort ${n}` }] };
    },
  };

  const box: { current: AssistantRuntime | null } = { current: null };
  function Harness() {
    const runtime = useLocalRuntime(adapter, { unstable_enableMessageQueue: true });
    useQueueWrapUp(runtime);
    box.current = runtime;
    return (
      <AssistantRuntimeProvider runtime={runtime}>
        <div />
      </AssistantRuntimeProvider>
    );
  }
  render(<Harness />);
  const { thread } = box.current!;

  return {
    thread,
    runs,
    send: (text: string) =>
      act(async () => {
        thread.composer.setText(text);
        thread.composer.send();
      }),
    announce: (n: number) => act(async () => runs[n - 1]!.announce()),
    end: (n: number) => act(async () => runs[n - 1]!.end()),
    started: (n: number) => waitFor(() => expect(runs).toHaveLength(n)),
  };
}

describe('useQueueWrapUp', () => {
  beforeEach(() => {
    wrapUp.mockClear();
  });

  it('asks the running turn to finish once a message waits', async () => {
    const h = mount();
    await h.send('eins');
    await h.started(1);
    await h.announce(1);
    expect(wrapUp).not.toHaveBeenCalled();

    await h.send('zwei');
    await h.send('drei');
    expect(wrapUp.mock.calls).toEqual([['s1', true]]);
  });

  it('asks as soon as the stream has an id when the message came first', async () => {
    const h = mount();
    await h.send('eins');
    await h.started(1);
    await h.send('zwei');
    expect(wrapUp).not.toHaveBeenCalled();

    await h.announce(1);
    expect(wrapUp.mock.calls).toEqual([['s1', true]]);
  });

  it('takes it back when the message is removed again', async () => {
    const h = mount();
    await h.send('eins');
    await h.started(1);
    await h.announce(1);
    await h.send('zwei');
    await act(async () => {
      h.thread.composer.removeQueueItem(h.thread.composer.getState().queue[0]!.id);
    });
    expect(wrapUp.mock.calls).toEqual([
      ['s1', true],
      ['s1', false],
    ]);
  });

  it('does not cut an answer short for a message that already waited before it', async () => {
    const h = mount();
    await h.send('eins');
    await h.started(1);
    await h.announce(1);
    await h.send('zwei');
    await h.send('drei');
    await h.end(1);

    // "zwei" is being answered, "drei" was written before that answer began.
    await h.started(2);
    await h.announce(2);
    expect(wrapUp.mock.calls).toEqual([['s1', true]]);

    await h.send('vier');
    expect(wrapUp.mock.calls).toEqual([
      ['s1', true],
      ['s2', true],
    ]);
  });

  it('answers the waiting message next, with its attachment and run configuration', async () => {
    const h = mount();
    await h.send('eins');
    await h.started(1);
    await h.announce(1);

    await act(async () => {
      h.thread.append({
        role: 'user',
        content: [{ type: 'text', text: 'Nein, für Bayern' }],
        attachments: [
          {
            id: 'a1',
            type: 'document',
            name: 'bayern.txt',
            contentType: 'text/plain',
            status: { type: 'complete' },
            content: [{ type: 'text', text: 'Material' }],
          },
        ],
        runConfig: { custom: { mode: 'x' } },
      });
    });
    expect(wrapUp.mock.calls).toEqual([['s1', true]]);

    await h.end(1);
    await h.started(2);
    const { options } = h.runs[1]!;
    expect(options.runConfig).toEqual({ custom: { mode: 'x' } });
    expect(options.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(options.messages.at(-1)?.attachments?.[0]?.name).toBe('bayern.txt');
    // The shortened answer stays in the thread as a finished one.
    expect(options.messages[1]?.status).toMatchObject({ type: 'complete' });
  });
});
