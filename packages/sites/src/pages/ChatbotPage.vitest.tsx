import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ chatbots: [] as unknown[], remove: vi.fn() }));

vi.mock('../hooks/useChatbots', () => ({
  useChatbots: () => ({ data: { chatbots: m.chatbots }, isLoading: false, error: null }),
  useChatbot: (id: string | null) => ({
    data: id ? { chatbot: m.chatbots[0] } : null,
    isLoading: false,
    error: null,
    remove: m.remove,
    save: vi.fn(),
    isBusy: false,
  }),
}));
vi.mock('../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
// The form has its own test (ChatbotSettings.vitest.tsx).
vi.mock('../components/editor/settings/ChatbotSettings', () => ({
  CHATBOT_VIEW_TITLE: { main: 'Chatbot', aussehen: 'Aussehen' },
  ChatbotForm: ({ onView }: { onView: (view: string) => void }) => (
    <button type="button" onClick={() => onView('aussehen')}>
      Aussehen öffnen
    </button>
  ),
  chatbotFormKey: () => 'k',
}));
vi.mock('../SitesContext', () => ({
  useSitesPaths: () => ({
    overview: '/workplace?typ=site',
    chatbot: (slug: string) => `/sites/chatbots/${slug}`,
  }),
}));

import { ChatbotPage } from './ChatbotPage';

const SLUG = 'frag-anna-ab23cd';

function Where() {
  const { pathname, search } = useLocation();
  return <span data-testid="pfad">{pathname + search}</span>;
}

const renderPage = (onExit?: () => void) =>
  render(
    <MemoryRouter initialEntries={[`/sites/chatbots/${SLUG}`]}>
      <ChatbotPage slug={SLUG} {...(onExit ? { onExit } : {})} />
      <Where />
    </MemoryRouter>
  );

const deleteIt = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Mehr Aktionen' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Chatbot löschen' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Löschen' }));
};

describe('ChatbotPage', () => {
  beforeEach(() => {
    m.chatbots = [{ id: 'b1', slug: SLUG, name: 'Frag Anna', url: null, site: null }];
    m.remove.mockReset().mockResolvedValue(undefined);
  });

  it('goes to the overview path without onExit', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Zurück zu deinen Websites' }));
    expect(screen.getByTestId('pfad')).toHaveTextContent('/workplace?typ=site');
  });

  it('steps back to where the overview opened it, keeping its search', async () => {
    render(
      <MemoryRouter
        initialEntries={[
          '/workplace?typ=site&q=anna',
          { pathname: `/sites/chatbots/${SLUG}`, state: { fromOverview: true } },
        ]}
        initialIndex={1}
      >
        <ChatbotPage slug={SLUG} />
        <Where />
      </MemoryRouter>
    );
    await userEvent.click(screen.getByRole('button', { name: 'Zurück zu deinen Websites' }));
    expect(screen.getByTestId('pfad')).toHaveTextContent('/workplace?typ=site&q=anna');
  });

  it('leads back from a subview to the Chatbot, not out of the page', async () => {
    // As in current Chrome: a promise, which must not end up as an effect's cleanup.
    vi.stubGlobal('scrollTo', () => Promise.resolve());
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Aussehen öffnen' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Aussehen');
    await userEvent.click(screen.getByRole('button', { name: 'Zurück zum Chatbot' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Frag Anna');
    expect(screen.getByTestId('pfad')).toHaveTextContent(`/sites/chatbots/${SLUG}`);
  });

  it('returns to the overview after deleting', async () => {
    renderPage();
    await deleteIt();
    await vi.waitFor(() =>
      expect(screen.getByTestId('pfad')).toHaveTextContent('/workplace?typ=site')
    );
  });

  it('leaves through onExit where the host gives one', async () => {
    const onExit = vi.fn();
    renderPage(onExit);
    await userEvent.click(screen.getByRole('button', { name: 'Zurück zu deinen Websites' }));
    expect(onExit).toHaveBeenCalledOnce();
    expect(screen.getByTestId('pfad')).toHaveTextContent(`/sites/chatbots/${SLUG}`);
  });

  it('leaves through onExit after deleting too', async () => {
    const onExit = vi.fn();
    renderPage(onExit);
    await deleteIt();
    await vi.waitFor(() => expect(onExit).toHaveBeenCalledOnce());
    expect(screen.getByTestId('pfad')).toHaveTextContent(`/sites/chatbots/${SLUG}`);
  });

  it('leaves through onExit from an unknown Chatbot', async () => {
    m.chatbots = [];
    const onExit = vi.fn();
    renderPage(onExit);
    await userEvent.click(screen.getByRole('button', { name: 'Zu deinen Websites' }));
    expect(onExit).toHaveBeenCalledOnce();
  });
});
