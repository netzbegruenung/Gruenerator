import { NotebookChatProvider, useChatConfigStore } from '@gruenerator/chat';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { readBotConfig, type BotConfig } from './botConfig';
import { BotThread } from './BotThread';
import { createVisitorFetch } from './visitorFetch';

import './bot.css';

/** A Chatbot's page on grsites: the Grün-O-Mat's chat, answering from the owner's notebooks. */
function BotApp({ config }: { config: BotConfig }) {
  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <main className="min-h-0 flex-1 overflow-hidden">
        <NotebookChatProvider
          collections={[{ id: 'chatbot', name: config.name, linkType: 'url' }]}
          mode="fast"
          endpoint={config.chatPath}
          dictation={false}
        >
          <BotThread config={config} />
        </NotebookChatProvider>
      </main>
      {/* The composer already says that answers can be wrong; the footer only links the policy. */}
      <footer className="flex items-center justify-center border-t border-border px-4 py-2">
        <a
          href={config.datenschutzPath}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-foreground-muted underline underline-offset-2 transition-colors hover:text-foreground"
        >
          Datenschutz
        </a>
      </footer>
    </div>
  );
}

const root = document.getElementById('root');
const config = readBotConfig(document);
if (root && config) {
  useChatConfigStore.getState().configure({
    fetch: createVisitorFetch(config),
    onUnauthorized: () => {},
  });
  // The composer reads through react-query; nothing here is fetched twice, so no retries.
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <BotApp config={config} />
      </QueryClientProvider>
    </StrictMode>
  );
}
