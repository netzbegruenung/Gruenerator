import { type ThreadMessageLike } from '@assistant-ui/react';
import { NotebookChatProvider } from '@gruenerator/chat';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { type BotConfig } from './botConfig';
import { BotThread } from './BotThread';

const config: BotConfig = {
  name: 'Frag Anna',
  greeting: 'Hallo! Frag mich zu meinen Themen.',
  suggestions: ['Was planst du für Radwege?', 'Wie erreiche ich dich?'],
  chatPath: '/bot/frag-anna-abc123',
  token: 'tok',
  hasContact: true,
  theme: 'light',
};

/** As `main.tsx` mounts it, minus the visitor fetch: nothing here asks a server. */
function renderBot(initialMessages: ThreadMessageLike[] = []) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <main>
        <NotebookChatProvider
          initialMessages={initialMessages}
          collections={[{ id: 'chatbot', name: config.name, linkType: 'url' }]}
          mode="fast"
          endpoint={config.chatPath}
          dictation={false}
        >
          <BotThread config={config} />
        </NotebookChatProvider>
      </main>
    </QueryClientProvider>
  );
}

const ANSWERED: ThreadMessageLike[] = [
  { role: 'user', content: [{ type: 'text', text: 'Was planst du für Radwege?' }] },
  {
    role: 'assistant',
    content: [{ type: 'text', text: 'Ich will mehr geschützte Radwege.[1]' }],
    metadata: {
      custom: {
        citations: [
          {
            index: '1',
            document_title: 'Programm',
            cited_text: 'Geschützte Radwege',
            source_url: null,
          },
        ],
      },
    },
  },
];

describe('BotThread', () => {
  it('says it is an AI and that questions are not kept, before the first question', async () => {
    const { container } = renderBot();
    expect(
      screen.getByText(/KI-Chatbot · antwortet nur aus freigegebenen Unterlagen/)
    ).toBeVisible();
    expect(screen.getByText(/Deine Fragen werden nicht gespeichert/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Datenschutz' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Frage an Frag Anna' })).toBeVisible();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('keeps the AI label after the first question and offers a plain-language retry', async () => {
    const { container } = renderBot(ANSWERED);
    expect(screen.getByText(/KI-Chatbot/)).toBeVisible();
    expect(await screen.findByRole('button', { name: 'Einfacher erklären' })).toBeVisible();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('announces the finished answer politely, without its source markers', async () => {
    renderBot(ANSWERED);
    const status = screen
      .getAllByRole('status')
      .find((node) => node.textContent?.includes('geschützte Radwege'));
    expect(status?.textContent).toBe('Ich will mehr geschützte Radwege.');
    expect(status).toHaveAttribute('aria-atomic', 'true');
  });
});
