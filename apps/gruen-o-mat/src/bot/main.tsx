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

/** `theme=auto`: follow the device, also when it switches while the chat is open. */
function followDeviceTheme(): void {
  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    if (dark.matches) document.documentElement.setAttribute('data-theme', 'dark');
    else document.documentElement.removeAttribute('data-theme');
  };
  apply();
  dark.addEventListener('change', apply);
}

const root = document.getElementById('root');
const config = readBotConfig(document);
if (config?.theme === 'auto') followDeviceTheme();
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
