import { useChatConfigStore } from '@gruenerator/chat';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';

import { ChatPage } from './pages/ChatPage';
import { EmbedChatPage } from './pages/EmbedChatPage';
import { StartPage } from './pages/StartPage';
import { WidgetPage } from './pages/WidgetPage';

// The composer reads through react-query; nothing here is fetched twice, so no retries.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

export function App() {
  useEffect(() => {
    useChatConfigStore.getState().configure({
      fetch: (url, opts) => fetch(url, { ...opts }),
      onUnauthorized: () => {},
    });
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<StartPage />} />
          <Route path="/chat/:collectionId" element={<ChatPage />} />
          <Route path="/embed/:collectionId" element={<EmbedChatPage />} />
          <Route path="/widget/:collectionId" element={<WidgetPage />} />
          <Route path="*" element={<StartPage />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
