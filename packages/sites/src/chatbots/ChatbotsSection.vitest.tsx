import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({
  chatbots: { current: null as unknown },
  createBot: vi.fn(),
}));

vi.mock('../hooks/useChatbots', () => ({
  useChatbots: () => ({
    data: hoisted.chatbots.current,
    create: hoisted.createBot,
    isCreating: false,
  }),
}));
vi.mock('../hooks/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }),
}));
vi.mock('../SitesContext', () => ({
  FROM_OVERVIEW_STATE: { fromOverview: true },
  useSitesPaths: () => ({ chatbot: (slug: string) => `/sites/chatbots/${slug}` }),
}));

import { ChatbotsSection } from './ChatbotsSection';

const bot = (over: Record<string, unknown> = {}) => ({
  id: 'b1',
  slug: 'frag-anna-ab12cd',
  url: 'https://grsites.de/bot/frag-anna-ab12cd',
  name: 'Frag Anna',
  enabled: true,
  problem: null,
  site: null,
  questions_today: 3,
  ...over,
});

const setBots = (chatbots: unknown[], limit = 10) => {
  hoisted.chatbots.current = { chatbots, limit, publicOrigin: 'https://grsites.de' };
};

function Where() {
  const { pathname, ...location } = useLocation();
  const state: unknown = location.state;
  return (
    <>
      <span data-testid="pfad">{pathname}</span>
      <span data-testid="state">{JSON.stringify(state)}</span>
    </>
  );
}

const renderSection = () =>
  render(
    <MemoryRouter initialEntries={['/workplace']}>
      <Routes>
        <Route path="/workplace" element={<ChatbotsSection />} />
        <Route path="/sites/chatbots/:slug" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );

describe('ChatbotsSection', () => {
  beforeEach(() => {
    hoisted.chatbots.current = null;
    hoisted.createBot.mockReset();
  });

  it('is left out while Chatbots are not open to the person', () => {
    renderSection();
    expect(screen.queryByRole('region', { name: 'Chatbots' })).toBeNull();
  });

  it('lists the Chatbots with status, Website and today count', () => {
    setBots([
      bot(),
      bot({
        id: 'b2',
        slug: 'zwei-ef34',
        url: 'https://grsites.de/bot/zwei-ef34',
        name: 'Zwei',
        enabled: false,
        site: { id: 's', handle: 'anna', title: 'Anna' },
      }),
    ]);
    renderSection();
    const section = screen.getByRole('region', { name: 'Chatbots' });
    expect(within(section).getByText('2 von 10')).toBeInTheDocument();
    expect(within(section).getByText('Antwortet')).toBeInTheDocument();
    expect(within(section).getByText('Aus')).toBeInTheDocument();
    expect(within(section).getByText('grsites.de/bot/frag-anna-ab12cd')).toBeInTheDocument();
    expect(within(section).getByText(/Website: Anna/)).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: /Frag Anna/ })).toHaveAttribute(
      'href',
      '/sites/chatbots/frag-anna-ab12cd'
    );
  });

  it('tells the Chatbot page that the overview opened it', async () => {
    setBots([bot()]);
    renderSection();
    await userEvent.click(screen.getByRole('link', { name: /Frag Anna/ }));
    expect(screen.getByTestId('state')).toHaveTextContent('{"fromOverview":true}');
  });

  it('creates a standalone Chatbot and opens its editor', async () => {
    setBots([]);
    hoisted.createBot.mockResolvedValue({ chatbot: { slug: 'neu-xy12ab' } });
    renderSection();
    await userEvent.click(screen.getByRole('button', { name: 'Chatbot anlegen' }));
    expect(await screen.findByTestId('pfad')).toHaveTextContent('/sites/chatbots/neu-xy12ab');
  });

  it('offers no new Chatbot at the limit', () => {
    setBots([bot()], 1);
    renderSection();
    expect(screen.getByRole('button', { name: 'Neuer Chatbot' })).toBeDisabled();
  });
});
