import { DEFAULT_SITE_CHATBOT_APPEARANCE, type SiteChatbotResponse } from '@gruenerator/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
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

import { CHATBOT_VIEW_TITLE, ChatbotSettings, type ChatbotView } from './ChatbotSettings';
import { Subview } from './Subview';

function Host() {
  const [view, setView] = useState<ChatbotView>('main');
  return (
    <Subview title={CHATBOT_VIEW_TITLE[view]} onBack={() => setView('main')}>
      <ChatbotSettings siteId="s1" siteTitle="Anna" view={view} onView={setView} />
    </Subview>
  );
}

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
      <Host />
    </QueryClientProvider>
  );
  return userEvent.setup();
}

type User = ReturnType<typeof userEvent.setup>;
const openRow = async (user: User, name: RegExp) =>
  user.click(await screen.findByRole('button', { name }));
const back = (user: User) => user.click(screen.getByRole('button', { name: 'Einstellungen' }));
const addSource = async (user: User, name: string | RegExp) => {
  await user.click(await screen.findByRole('button', { name: 'Quelle hinzufügen' }));
  await user.click(await screen.findByRole('menuitem', { name }));
};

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
    await addSource(user, 'Programm');
    await addSource(user, 'Reden');
    await openRow(user, /^Gespräch/);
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
    await addSource(user, 'Programm');
    await openRow(user, /^Gespräch/);
    const contact = await screen.findByLabelText('Kontakt');
    await user.type(contact, 'javascript:alert(1)');
    expect(contact).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeDisabled();
    await user.clear(contact);
    await user.type(contact, 'anna@beispiel.de');
    expect(contact).toHaveAttribute('aria-invalid', 'false');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(api.setSiteChatbot.mock.calls[0]?.[0]).toMatchObject({
      body: { contact_url: 'anna@beispiel.de' },
    });
  });

  it('reads the Website in by default and saves fixed answers', async () => {
    api.getSiteChatbot.mockResolvedValue(reply());
    api.setSiteChatbot.mockResolvedValue(reply());
    const user = renderPanel();
    expect(await screen.findByText('Diese Website')).toBeInTheDocument();
    await openRow(user, /^Feste Antworten/);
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
    await addSource(user, /Die Grünen \(Österreich\)/);
    await addSource(user, 'Programm');
    await addSource(user, 'Reden');
    expect(screen.getByRole('button', { name: 'Quelle hinzufügen' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(api.setSiteChatbot.mock.calls[0]?.[0]).toMatchObject({
      body: { notebook_ids: ['gruene-at-system', 'nb1', 'nb2'] },
    });
  });

  it('allows at most three notebooks', async () => {
    api.getSiteChatbot.mockResolvedValue(reply());
    const user = renderPanel();
    for (const name of ['Programm', 'Reden', 'Presse']) {
      await addSource(user, name);
    }
    const add = screen.getByRole('button', { name: 'Quelle hinzufügen' });
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription(/Mehr als 3 Notebooks gehen nicht/);
    await user.click(screen.getByRole('button', { name: 'Reden entfernen' }));
    // At once, not a frame later: late focus would close a menu opened in between (#7119).
    expect(add).toHaveFocus();
    await addSource(user, 'Archiv');
    expect(screen.getByRole('button', { name: 'Archiv entfernen' })).toBeInTheDocument();
  });

  it('takes the Website out of the sources and offers it again', async () => {
    api.getSiteChatbot.mockResolvedValue(reply());
    api.setSiteChatbot.mockResolvedValue(reply());
    const user = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Diese Website entfernen' }));
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(api.setSiteChatbot.mock.calls[0]?.[0]).toMatchObject({
      body: { use_site_content: false },
    });
    await addSource(user, 'Diese Website');
    expect(screen.getByRole('button', { name: 'Diese Website entfernen' })).toBeInTheDocument();
  });

  it('keeps what was typed across the views and opens the one with something missing', async () => {
    api.getSiteChatbot.mockResolvedValue(reply());
    const user = renderPanel();
    await openRow(user, /^Feste Antworten/);
    await user.click(screen.getByRole('button', { name: 'Feste Antwort hinzufügen' }));
    await user.type(screen.getByLabelText('Frage 1'), 'Wann?');
    await back(user);
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(api.setSiteChatbot).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Frage 1')).toHaveValue('Wann?');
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
    const user = renderPanel();
    expect(
      await screen.findByText('Der Chatbot erscheint, sobald die Website veröffentlicht ist.')
    ).toBeInTheDocument();
    expect(screen.queryByDisplayValue('https://grsites.de/anna/chat')).toBeNull();
    await openRow(user, /^Nutzung/);
    expect(screen.getByText(/^Heute 0 von 300 Fragen/)).toBeInTheDocument();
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
    await openRow(user, /^Einbetten/);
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
    await openRow(user, /^Einbetten/);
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
    await back(user);
    await openRow(user, /^Aussehen/);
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
    await openRow(user, /^Gespräch/);
    await user.type(await screen.findByLabelText('Kontakt'), 'anna@beispiel.de');
    await back(user);
    expect(screen.getByText(/Speichere zuerst/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    await vi.waitFor(() => expect(screen.queryByText(/Speichere zuerst/)).toBeNull());
    await openRow(user, /^Gespräch/);
    expect(screen.getByLabelText('Kontakt')).toHaveValue('mailto:anna@beispiel.de');
  });

  it('has no axe violations', async () => {
    api.getSiteChatbot.mockResolvedValueOnce(reply());
    renderPanel();
    await screen.findByRole('button', { name: 'Quelle hinzufügen' });
    // The render container, like BlogPages: the panel sits inside the editor's landmarks.
    expect(await axe(document.body.firstElementChild as HTMLElement)).toHaveNoViolations();
  });
});
