import { DEFAULT_SITE_CHATBOT_APPEARANCE, type SiteChatbotResponse } from '@gruenerator/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

const api = vi.hoisted(() => ({
  getSiteChatbot: vi.fn(),
  setSiteChatbot: vi.fn(),
  removeSiteChatbot: vi.fn(),
}));

vi.mock('@gruenerator/shared/api', () => ({ getContractsClient: () => ({ sites: api }) }));
vi.mock('../../../hooks/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }),
}));

import { ChatbotSettings } from './ChatbotSettings';

const NOTEBOOKS = [
  { id: 'nb1', name: 'Programm' },
  { id: 'nb2', name: 'Reden' },
  { id: 'nb3', name: 'Presse' },
  { id: 'nb4', name: 'Archiv' },
];
const reply = (patch: Partial<SiteChatbotResponse> = {}) => ({
  status: 200,
  body: {
    chatbot: null,
    notebooks: NOTEBOOKS,
    system_notebooks: [],
    usage: [],
    limits: { perBotPerDay: 300 },
    ...patch,
  } satisfies SiteChatbotResponse,
});

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ChatbotSettings siteId="s1" siteTitle="Anna" />
    </QueryClientProvider>
  );
  return userEvent.setup();
}

describe('ChatbotSettings', () => {
  beforeEach(() => {
    for (const fn of Object.values(api)) fn.mockReset();
  });

  it('renders nothing while Chatbots are not open to the person', async () => {
    api.getSiteChatbot.mockResolvedValue({ status: 404, body: { error: 'nein' } });
    renderPanel();
    await vi.waitFor(() => expect(api.getSiteChatbot).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Speichern' })).toBeNull();
  });

  it('sets a Chatbot up from chosen notebooks, voice, model and suggestions', async () => {
    api.getSiteChatbot.mockResolvedValue(reply());
    api.setSiteChatbot.mockResolvedValue(reply());
    const user = renderPanel();
    await user.click(await screen.findByLabelText('Programm'));
    await user.click(screen.getByLabelText('Reden'));
    await user.click(screen.getByLabelText('In deinem Namen (Ich-Form)'));
    await user.selectOptions(screen.getByLabelText('Modell'), 'mistral_nano');
    await user.type(screen.getByLabelText('Vorgeschlagene Fragen'), 'Radwege?{enter}{enter}Wo?');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(api.setSiteChatbot.mock.calls[0]?.[0]).toMatchObject({
      params: { id: 's1' },
      body: {
        enabled: true,
        name: 'Frag Anna',
        notebook_ids: ['nb1', 'nb2'],
        voice: 'first_person',
        model: 'mistral_nano',
        suggestions: ['Radwege?', 'Wo?'],
        show_launcher: true,
      },
    });
  });

  it('takes an e-mail or https link as contact and blocks saving anything else', async () => {
    api.getSiteChatbot.mockResolvedValue(reply());
    api.setSiteChatbot.mockResolvedValue(reply());
    const user = renderPanel();
    const contact = await screen.findByLabelText('Kontakt');
    await user.type(contact, 'javascript:alert(1)');
    expect(contact).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeDisabled();
    await user.clear(contact);
    await user.type(contact, 'anna@beispiel.de');
    expect(contact).toHaveAttribute('aria-invalid', 'false');
    await user.click(screen.getByLabelText('Programm'));
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(api.setSiteChatbot.mock.calls[0]?.[0]).toMatchObject({
      body: { contact_url: 'anna@beispiel.de' },
    });
  });

  it('reads the Website in by default and saves fixed answers', async () => {
    api.getSiteChatbot.mockResolvedValue(reply());
    api.setSiteChatbot.mockResolvedValue(reply());
    const user = renderPanel();
    const siteContent = await screen.findByLabelText('Inhalte der Website als Quelle');
    expect(siteContent).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Feste Antwort hinzufügen' }));
    await user.type(screen.getByLabelText('Frage 1'), 'Wann ist Sprechstunde?');
    await user.type(screen.getByLabelText('Antwort'), 'Dienstags um 17 Uhr.');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(api.setSiteChatbot.mock.calls[0]?.[0]).toMatchObject({
      body: {
        use_site_content: true,
        faq: [{ question: 'Wann ist Sprechstunde?', answer: 'Dienstags um 17 Uhr.' }],
      },
    });
  });

  it('offers the system notebooks of the person’s country and counts them against the limit', async () => {
    api.getSiteChatbot.mockResolvedValue(
      reply({
        system_notebooks: [
          { id: 'gruene-at-system', name: 'Die Grünen (Österreich)', description: 'Positionen' },
        ],
      })
    );
    api.setSiteChatbot.mockResolvedValue(reply());
    const user = renderPanel();
    await user.click(await screen.findByLabelText(/Die Grünen \(Österreich\)/));
    await user.click(screen.getByLabelText('Programm'));
    await user.click(screen.getByLabelText('Reden'));
    expect(screen.getByLabelText('Presse')).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(api.setSiteChatbot.mock.calls[0]?.[0]).toMatchObject({
      body: { notebook_ids: ['gruene-at-system', 'nb1', 'nb2'] },
    });
  });

  it('allows at most three notebooks', async () => {
    api.getSiteChatbot.mockResolvedValue(reply());
    const user = renderPanel();
    for (const name of ['Programm', 'Reden', 'Presse']) {
      await user.click(await screen.findByLabelText(name));
    }
    expect(screen.getByLabelText('Archiv')).toBeDisabled();
  });

  it('names why a switched-on Chatbot does not answer, and the day count', async () => {
    api.getSiteChatbot.mockResolvedValue(
      reply({
        chatbot: {
          id: 'c1',
          slug: 'frag-anna-ab12cd',
          site: null,
          embed_origins: [],
          enabled: true,
          name: 'Frag Anna',
          greeting: '',
          suggestions: [],
          voice: 'assistant',
          model: 'gemma_balanced',
          instructions: '',
          notebook_ids: ['nb1'],
          show_launcher: true,
          contact_url: '',
          use_site_content: false,
          faq: [],
          appearance: DEFAULT_SITE_CHATBOT_APPEARANCE,
          url: 'https://grsites.de/anna/chat',
          problem: 'not_published',
        },
        usage: [],
      })
    );
    renderPanel();
    expect(
      await screen.findByText('Der Chatbot erscheint, sobald die Website veröffentlicht ist.')
    ).toBeInTheDocument();
    expect(screen.getByText(/^Heute 0 von 300 Fragen/)).toBeInTheDocument();
    expect(screen.queryByDisplayValue('https://grsites.de/anna/chat')).toBeNull();
  });

  it('adds and removes embed domains and shows the iframe code', async () => {
    api.getSiteChatbot.mockResolvedValue(
      reply({
        chatbot: {
          id: 'c1',
          slug: 'frag-anna-ab12cd',
          site: null,
          embed_origins: [],
          enabled: true,
          name: 'Frag Anna',
          greeting: '',
          suggestions: [],
          voice: 'assistant',
          model: 'gemma_balanced',
          instructions: '',
          notebook_ids: ['nb1'],
          show_launcher: true,
          contact_url: '',
          use_site_content: false,
          faq: [],
          appearance: DEFAULT_SITE_CHATBOT_APPEARANCE,
          url: 'https://grsites.de/anna/chat',
          problem: null,
        },
      })
    );
    api.setSiteChatbot.mockResolvedValue(reply());
    const user = renderPanel();
    expect(screen.queryByLabelText('Einbettungs-Code')).toBeNull();
    await user.type(await screen.findByLabelText('Domain hinzufügen'), 'nicht gültig');
    await user.click(screen.getByRole('button', { name: 'Hinzufügen' }));
    expect(screen.getByRole('alert')).toHaveTextContent('keine gültige Domain');
    await user.clear(screen.getByLabelText('Domain hinzufügen'));
    await user.type(screen.getByLabelText('Domain hinzufügen'), 'Beispiel.de');
    await user.click(screen.getByRole('button', { name: 'Hinzufügen' }));
    expect(screen.getByText('https://beispiel.de')).toBeInTheDocument();
    expect(screen.getByLabelText('Einbettungs-Code')).toHaveValue(
      '<iframe src="https://grsites.de/anna/chat" title="Frag Anna" style="width:100%;height:600px;border:0" allow="clipboard-write" loading="lazy"></iframe>'
    );
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(api.setSiteChatbot.mock.calls[0]?.[0]).toMatchObject({
      body: { embed_origins: ['https://beispiel.de'] },
    });
  });

  it('a standalone Chatbot gets a colour and the button code with theme and open', async () => {
    api.getSiteChatbot.mockResolvedValue(
      reply({
        chatbot: {
          id: 'c1',
          slug: 'frag-anna-ab12cd',
          site: null,
          embed_origins: ['https://anna.de'],
          enabled: true,
          name: 'Frag Anna',
          greeting: '',
          suggestions: [],
          voice: 'assistant',
          model: 'gemma_balanced',
          instructions: '',
          notebook_ids: ['nb1'],
          show_launcher: true,
          contact_url: '',
          use_site_content: false,
          faq: [],
          appearance: DEFAULT_SITE_CHATBOT_APPEARANCE,
          url: 'https://grsites.de/bot/frag-anna-ab12cd',
          problem: null,
        },
      })
    );
    api.setSiteChatbot.mockResolvedValue(reply());
    const user = renderPanel();
    expect(await screen.findByLabelText('Knopf-Code')).toHaveValue(
      '<script src="https://grsites.de/bot/frag-anna-ab12cd/embed.js" async></script>'
    );
    await user.click(screen.getByLabelText('Dunkel'));
    await user.click(screen.getByLabelText('Chat beim Laden gleich öffnen'));
    expect(screen.getByLabelText('Knopf-Code')).toHaveValue(
      '<script src="https://grsites.de/bot/frag-anna-ab12cd/embed.js?theme=dark&open=1" async></script>'
    );
    expect((screen.getByLabelText('Einbettungs-Code') as HTMLTextAreaElement).value).toContain(
      'src="https://grsites.de/bot/frag-anna-ab12cd?theme=dark"'
    );
    await user.click(screen.getByLabelText('Klee'));
    await user.type(screen.getByLabelText('Beschriftung des Knopfs'), 'Frag mich');
    await user.click(screen.getByLabelText('links'));
    await user.click(screen.getByLabelText('Begrüßung als Blase zeigen'));
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(api.setSiteChatbot.mock.calls[0]?.[0]).toMatchObject({
      body: {
        appearance: {
          accent: 'klee',
          launcher_label: 'Frag mich',
          launcher_side: 'left',
          launcher_bubble: true,
        },
      },
    });
  });

  it('after a save the normalized values count as saved, so the trial opens', async () => {
    const saved = {
      id: 'c1',
      slug: 'frag-anna-ab12cd',
      site: { id: 's1', handle: 'anna', title: 'Anna' },
      embed_origins: [],
      enabled: true,
      name: 'Frag Anna',
      greeting: '',
      suggestions: [],
      voice: 'assistant' as const,
      model: 'gemma_balanced' as const,
      instructions: '',
      notebook_ids: ['nb1'],
      show_launcher: true,
      contact_url: '',
      use_site_content: false,
      faq: [],
      appearance: DEFAULT_SITE_CHATBOT_APPEARANCE,
      url: 'https://grsites.de/anna/chat',
      problem: null,
    };
    api.getSiteChatbot.mockResolvedValue(reply({ chatbot: saved }));
    api.setSiteChatbot.mockResolvedValue(
      reply({ chatbot: { ...saved, contact_url: 'mailto:anna@beispiel.de' } })
    );
    const user = renderPanel();
    await user.type(await screen.findByLabelText('Kontakt'), 'anna@beispiel.de');
    expect(screen.getByText(/Speichere zuerst/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    await vi.waitFor(() => expect(screen.queryByText(/Speichere zuerst/)).toBeNull());
    expect(screen.getByLabelText('Kontakt')).toHaveValue('mailto:anna@beispiel.de');
  });

  it('has no axe violations', async () => {
    api.getSiteChatbot.mockResolvedValueOnce(reply());
    renderPanel();
    await screen.findByLabelText('Programm');
    // The render container, like BlogPages: the panel sits inside the editor's landmarks.
    expect(await axe(document.body.firstElementChild as HTMLElement)).toHaveNoViolations();
  });
});
