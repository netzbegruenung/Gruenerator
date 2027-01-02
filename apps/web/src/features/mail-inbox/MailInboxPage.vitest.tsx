import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { StrictMode } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../stores/authStore';
import { server } from '../../test/msw-server';
import { axe, render, renderWithProviders, screen, waitFor } from '../../test-utils';

import MailInboxPage from './MailInboxPage';
import MailMessagePage from './MailMessagePage';

import type { MailInboxMessage, MailInboxMessageSummary } from '@gruenerator/contracts';
import type * as GrueneratorUi from '@gruenerator/ui';

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('@gruenerator/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof GrueneratorUi>()),
  toast,
}));

const API = 'http://localhost/api/mail-inbox';
const ID = '11111111-1111-4111-8111-111111111111';

const summary = (over: Partial<MailInboxMessageSummary> = {}): MailInboxMessageSummary => ({
  id: ID,
  slugSuffix: 'abc234',
  status: 'accepted',
  rejectReason: null,
  from: 'kim@example.org',
  subject: 'Radweg am Anger',
  receivedAt: '2027-01-01T10:00:00.000Z',
  attachmentCount: 0,
  spamSuspect: false,
  canConfirmSender: false,
  ...over,
});

const detail = (over: Partial<MailInboxMessage> = {}): MailInboxMessage => ({
  ...summary(),
  to: 'mail@example.org',
  sentAt: null,
  text: 'Hallo',
  attachments: [],
  ...over,
});

const REJECTED = summary({
  id: '22222222-2222-4222-8222-222222222222',
  slugSuffix: 'def567',
  status: 'rejected',
  rejectReason: 'sender_unconfirmed',
  from: 'toni@example.org',
  subject: 'Zweite Mail',
  canConfirmSender: true,
});

function serve(messages: MailInboxMessageSummary[]) {
  server.use(
    http.get(API, () =>
      HttpResponse.json({
        address: 'eingang-x7@mail.example.org',
        senders: [{ id: ID, email: 'kim@example.org', confirmed: true }],
      })
    ),
    http.get(`${API}/messages`, () => HttpResponse.json({ messages, nextBefore: null }))
  );
}

const renderMail = (mail: MailInboxMessage) => {
  server.use(http.get(`${API}/messages/:ref`, () => HttpResponse.json(mail)));
  return renderWithProviders(
    <Routes>
      <Route path="/mail-eingang/:ref" element={<MailMessagePage />} />
      <Route path="/mail-eingang" element={<p>Liste</p>} />
    </Routes>,
    { route: '/mail-eingang/abc234' }
  );
};

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ user: { id: 'u1', email: 'me@example.org' } as never });
});

afterEach(() => {
  window.history.replaceState({}, '', '/');
});

describe('MailInboxPage', () => {
  it('lists accepted and rejected mails and offers to confirm only where possible', async () => {
    serve([
      summary(),
      REJECTED,
      summary({
        id: '33333333-3333-4333-8333-333333333333',
        status: 'rejected',
        rejectReason: 'not_authentic',
        from: '',
        subject: null,
      }),
    ]);
    const { container } = renderWithProviders(<MailInboxPage />);

    expect(await screen.findByRole('link', { name: 'Radweg am Anger' })).toHaveAttribute(
      'href',
      '/mail-eingang/abc234'
    );
    expect(screen.getByText('Abgewiesen: Absender nicht bestätigt')).toBeInTheDocument();
    expect(screen.getByText('Abgewiesen: Absender ließ sich nicht prüfen')).toBeInTheDocument();
    expect(screen.getByText(/Unbekannter Absender/)).toBeInTheDocument();
    expect(screen.getByText('Ohne Betreff')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Adresse bestätigen/ })).toHaveLength(1);
    expect(
      screen.getByRole('button', { name: 'Adresse bestätigen toni@example.org' })
    ).toBeInTheDocument();
    expect(await screen.findByLabelText('E-Mail-Adresse')).toHaveValue('me@example.org');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('says so when the server has no mailbox, without offering a retry', async () => {
    const notFound = () => HttpResponse.json({ error: 'Nicht gefunden.' }, { status: 404 });
    server.use(http.get(API, notFound), http.get(`${API}/messages`, notFound));
    renderWithProviders(<MailInboxPage />);
    expect(
      await screen.findByText('Der Mail-Eingang ist auf diesem Server nicht eingerichtet.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Erneut versuchen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Mails' })).not.toBeInTheDocument();
  });

  it('shows the empty state', async () => {
    serve([]);
    renderWithProviders(<MailInboxPage />);
    expect(
      await screen.findByText('Noch keine Mails. Leite eine Mail an deine Adresse weiter.')
    ).toBeInTheDocument();
  });

  it('does not read a failed load as no mails', async () => {
    serve([]);
    server.use(
      http.get(`${API}/messages`, () => HttpResponse.json({ error: 'kaputt' }, { status: 500 }))
    );
    renderWithProviders(<MailInboxPage />);
    expect(await screen.findByText('Die Mails konnten nicht geladen werden.')).toBeInTheDocument();
    expect(screen.queryByText(/Noch keine Mails/)).not.toBeInTheDocument();
  });

  it('ties a refused sender to the field', async () => {
    serve([]);
    server.use(
      http.post(`${API}/senders`, () =>
        HttpResponse.json({ code: 'SENDER_TAKEN' }, { status: 409 })
      )
    );
    const { user } = renderWithProviders(<MailInboxPage />);
    const field = await screen.findByLabelText('E-Mail-Adresse');
    await user.click(screen.getByRole('button', { name: 'Adresse hinzufügen' }));
    expect(
      await screen.findByText('Diese Adresse hat schon eine andere Person bestätigt.')
    ).toBeInTheDocument();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(
      'Diese Adresse hat schon eine andere Person bestätigt.'
    );
  });

  it('takes the token out of the address bar before confirming, and confirms once', async () => {
    serve([]);
    const requests: Array<{ search: string; body: unknown }> = [];
    server.use(
      http.post(`${API}/senders/confirm`, async ({ request }) => {
        requests.push({ search: window.location.search, body: await request.json() });
        return HttpResponse.json({ error: 'weg' }, { status: 410 });
      })
    );
    window.history.replaceState({}, '', '/mail-eingang?bestaetigen=tok123');
    const entries = window.history.length;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <StrictMode>
        <QueryClientProvider client={client}>
          <BrowserRouter>
            <MailInboxPage />
          </BrowserRouter>
        </QueryClientProvider>
      </StrictMode>
    );

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining('abgelaufen oder schon verwendet')
      )
    );
    expect(requests).toEqual([{ search: '', body: { token: 'tok123' } }]);
    expect(window.history.length).toBe(entries);
  });
});

describe('MailInboxPage actions', () => {
  it.each([
    [409, { code: 'SENDER_LIMIT' }, /Mehr als 10 Absender/],
    [429, { error: 'zu viele' }, /Zu viele Bestätigungsmails/],
  ])('says why adding a sender failed (%i)', async (status, body, message) => {
    serve([]);
    server.use(http.post(`${API}/senders`, () => HttpResponse.json(body, { status })));
    const { user } = renderWithProviders(<MailInboxPage />);
    await screen.findByLabelText('E-Mail-Adresse');
    await user.click(screen.getByRole('button', { name: 'Adresse hinzufügen' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('asks for a valid address without calling the server', async () => {
    serve([]);
    const { user } = renderWithProviders(<MailInboxPage />);
    const field = await screen.findByLabelText('E-Mail-Adresse');
    await user.clear(field);
    await user.type(field, 'kein-at');
    await user.click(screen.getByRole('button', { name: 'Adresse hinzufügen' }));
    expect(field).toHaveAccessibleDescription('Bitte gib eine gültige E-Mail-Adresse ein.');
  });

  it('tells the person to forward the mail again', async () => {
    serve([REJECTED]);
    server.use(
      http.post(`${API}/senders`, () =>
        HttpResponse.json({ id: ID, email: 'toni@example.org', confirmed: false })
      )
    );
    const { user } = renderWithProviders(<MailInboxPage />);
    expect(
      await screen.findByText('Bestätige die Adresse und leite die Mail danach noch einmal weiter.')
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Adresse bestätigen/ }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('noch einmal weiter'))
    );
  });

  it('says that a sender is confirmed after the link', async () => {
    serve([]);
    server.use(
      http.post(`${API}/senders/confirm`, () =>
        HttpResponse.json({ id: ID, email: 'kim@example.org', confirmed: true })
      )
    );
    renderWithProviders(<MailInboxPage />, { route: '/mail-eingang?bestaetigen=tok123' });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('kim@example.org ist jetzt bestätigt.')
    );
  });

  it('loads older mails', async () => {
    serve([]);
    server.use(
      http.get(`${API}/messages`, ({ request }) =>
        new URL(request.url).searchParams.get('before') === 'cursor-1'
          ? HttpResponse.json({
              messages: [REJECTED],
              nextBefore: null,
            })
          : HttpResponse.json({ messages: [summary()], nextBefore: 'cursor-1' })
      )
    );
    const { user } = renderWithProviders(<MailInboxPage />);
    await user.click(await screen.findByRole('button', { name: 'Ältere Mails laden' }));
    expect(await screen.findByText('Zweite Mail')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Radweg am Anger' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ältere Mails laden' })).not.toBeInTheDocument();
  });

  it('takes the focus to the list after a delete', async () => {
    serve([]);
    renderWithProviders(<MailInboxPage />, {
      route: { pathname: '/mail-eingang', state: { focusList: true } },
    });
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Mails' })).toHaveFocus());
  });
});

describe('MailMessagePage', () => {
  it('shows markup in a mail as text', async () => {
    const text = '<img src=x onerror=alert(1)> https://example.org';
    const { container } = renderMail(
      detail({
        text,
        attachments: [{ id: ID, name: 'plan.pdf', mimeType: 'application/pdf', sizeBytes: 2048 }],
      })
    );
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByRole('link', { name: /example\.org/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /plan\.pdf \(2\.0 KB\)/ })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('moves an accepted mail to the Papierkorb and offers the way back', async () => {
    server.use(http.delete(`${API}/messages/:id`, () => new HttpResponse(null, { status: 204 })));
    const { user } = renderMail(detail());
    await user.click(await screen.findByRole('button', { name: 'Löschen' }));
    expect(await screen.findByText('Liste')).toBeInTheDocument();
    expect(toast).toHaveBeenCalledWith(
      '„Radweg am Anger“ wurde in den Papierkorb verschoben.',
      expect.objectContaining({
        action: expect.objectContaining({ label: 'Rückgängig' }) as unknown,
      })
    );
  });

  it('offers no delete for a rejected mail', async () => {
    renderMail(detail({ status: 'rejected', rejectReason: 'quota' }));
    expect(
      await screen.findByText('Abgewiesen: Tagesgrenze von 50 Mails erreicht')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Löschen' })).not.toBeInTheDocument();
  });

  it('tells a missing mail from a failed load', async () => {
    server.use(
      http.get(`${API}/messages/:ref`, () => HttpResponse.json({ error: 'nein' }, { status: 404 }))
    );
    renderWithProviders(
      <Routes>
        <Route path="/mail-eingang/:ref" element={<MailMessagePage />} />
      </Routes>,
      { route: '/mail-eingang/weg234' }
    );
    expect(
      await screen.findByRole('heading', { name: 'Diese Mail gibt es nicht.' })
    ).toBeInTheDocument();
  });
});
