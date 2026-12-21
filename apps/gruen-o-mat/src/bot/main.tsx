import { NotebookChatProvider, useChatConfigStore } from '@gruenerator/chat';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { readBotConfig, type BotConfig } from './botConfig';
import { loadHistory } from './botHistory';
import { BotThread } from './BotThread';
import { createVisitorFetch } from './visitorFetch';

import './bot.css';

/** A Chatbot's page on grsites: the Grün-O-Mat's chat, answering from the owner's notebooks. */
function BotApp({ config }: { config: BotConfig }) {
  return (
    <main className="h-full overflow-hidden">
      <NotebookChatProvider
        initialMessages={loadHistory(config.chatPath)}
        collections={[{ id: 'chatbot', name: config.name, linkType: 'url' }]}
        mode="fast"
        endpoint={config.chatPath}
        dictation={false}
      >
        <BotThread config={config} />
      </NotebookChatProvider>
    </main>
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
