/**
 * Eine Nachricht aus Tausenden `>` (verschachtelte Zitate) brachte den
 * Markdown-Renderer an die Stapelgrenze und damit den ganzen Chat zum Absturz.
 * Streamdown (Standard-Renderer) zerlegt mit `marked`, dessen Lexer je Ebene
 * rekursiert — ab ~1000 Listen- bzw. ~2000 Zitat-Ebenen ist der Stapel voll.
 * Geprüft wird mit der echten `AssistantMessage`: der Chat bleibt stehen und
 * zeigt den Rohtext.
 */
import {
  AssistantRuntimeProvider,
  ThreadPrimitive,
  useExternalStoreRuntime,
  type ThreadMessageLike,
} from '@assistant-ui/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AssistantMessage } from './AssistantMessage';

function Thread({ text }: { text: string }) {
  const runtime = useExternalStoreRuntime<ThreadMessageLike>({
    messages: [
      {
        id: 'a1',
        role: 'assistant',
        content: [{ type: 'text', text }],
        status: { type: 'complete', reason: 'stop' },
      },
    ],
    convertMessage: (m) => m,
    onNew: async () => {},
  });
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <ThreadPrimitive.Messages>{() => <AssistantMessage />}</ThreadPrimitive.Messages>
    </AssistantRuntimeProvider>
  );
}

describe('AssistantMessage — deeply nested markdown', () => {
  it.each([
    ['5000 ">" markers', `${'>'.repeat(5000)} x`],
    ['5000 nested list markers', `${'- '.repeat(5000)}x`],
  ])('renders a message of %s without throwing', (_label, text) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={client}>
        <Thread text={text} />
      </QueryClientProvider>
    );
    expect(container.textContent).toContain(text.slice(-20));
  });

  it('formats again once the text no longer breaks the renderer', () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrap = (text: string) => (
      <QueryClientProvider client={client}>
        <Thread text={text} />
      </QueryClientProvider>
    );
    const { container, rerender } = render(wrap(`${'>'.repeat(5000)} x`));
    expect(container.querySelector('[data-streamdown="strong"]')).toBeNull();

    rerender(wrap('Das ist **fett**.'));
    expect(container.querySelector('[data-streamdown="strong"]')?.textContent).toBe('fett');
  });
});
