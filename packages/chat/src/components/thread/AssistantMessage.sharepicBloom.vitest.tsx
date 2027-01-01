/**
 * One bloom from the order to the picture: it stands under the turn's sentence
 * before the `sharepic` call exists, and the call takes it over in that place.
 */
import {
  AssistantRuntimeProvider,
  AuiProvider,
  ThreadPrimitive,
  Tools,
  useAui,
  useExternalStoreRuntime,
  type ThreadMessageLike,
} from '@assistant-ui/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { grueneratorToolkit } from '../tool-ui/GrueneratorToolUIs';

import { AssistantMessage } from './AssistantMessage';

const SENTENCE = 'Ich setze „Sichere Radwege“ in Szene.';

function ToolScope({ children }: { children: ReactNode }) {
  const aui = useAui({ tools: Tools({ toolkit: grueneratorToolkit }) });
  return <AuiProvider value={aui}>{children}</AuiProvider>;
}

function Thread({ content, pending }: { content: ThreadMessageLike['content']; pending: boolean }) {
  const runtime = useExternalStoreRuntime<ThreadMessageLike>({
    isRunning: true,
    messages: [
      {
        id: 'a1',
        role: 'assistant',
        content,
        status: { type: 'running' },
        metadata: {
          custom: {
            progress: { stage: 'generating_image', message: '', sharepicPending: pending },
          },
        },
      },
    ],
    convertMessage: (m) => m,
    onNew: async () => {},
  });
  const aui = useAui();
  return (
    <AssistantRuntimeProvider aui={aui} runtime={runtime}>
      <ThreadPrimitive.Messages>{() => <AssistantMessage />}</ThreadPrimitive.Messages>
    </AssistantRuntimeProvider>
  );
}

function renderThread(content: ThreadMessageLike['content'], pending = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ToolScope>
        <Thread content={content} pending={pending} />
      </ToolScope>
    </QueryClientProvider>
  );
}

const blooms = () => screen.queryAllByRole('status', { name: 'Sharepic entsteht' });
const text = { type: 'text' as const, text: SENTENCE };
const call = {
  type: 'tool-call' as const,
  toolCallId: 'c1',
  toolName: 'sharepic',
  args: { text: 'Radwege' },
};

describe('AssistantMessage — sharepic bloom', () => {
  it.each([
    ['before anything is written', []],
    ['while the sentence stands', [text]],
    ['once the call runs', [text, call]],
  ])('shows exactly one bloom %s', async (_name, content) => {
    renderThread(content);
    // The toolkit registers in an effect, after the first render.
    await waitFor(() => expect(blooms()).toHaveLength(1));
  });

  it.each([
    ['before the call', [text]],
    ['during the call', [text, call]],
  ])('keeps the bloom under the sentence %s', async (_name, content) => {
    renderThread(content);
    const sentence = await screen.findByText(SENTENCE);
    expect(
      sentence.compareDocumentPosition(blooms()[0] as Node) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('shows none when no sharepic is on its way', () => {
    renderThread([text], false);
    expect(blooms()).toHaveLength(0);
  });
});
