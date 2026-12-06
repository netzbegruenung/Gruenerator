import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { server } from '../../test/msw-server';
import { axe, renderWithProviders, screen, waitFor } from '../../test-utils';

import FeedbackWidget from './FeedbackWidget';

// In jsdom gibt es nichts zu zeichnen; der echte Aufruf würde nur Warnungen liefern.
vi.mock('modern-screenshot', () => ({ domToJpeg: () => Promise.resolve(null) }));

const MESSAGES = 'http://localhost/api/support/messages';
const UNREAD = 'http://localhost/api/support/unread';

const reply = {
  id: 'm-2',
  role: 'admin',
  body: 'Danke, wir schauen uns das an.',
  createdAt: '2026-12-06T10:05:00.000Z',
  senderName: null,
  pageContext: null,
  attachmentId: null,
};

const originalWidth = window.innerWidth;

function setViewportWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
}

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

afterEach(() => setViewportWidth(originalWidth));

function useEmptyChat(unread = 0) {
  server.use(
    http.get(UNREAD, () => HttpResponse.json({ unread })),
    http.get(MESSAGES, () => HttpResponse.json({ messages: [] }))
  );
}

describe('FeedbackWidget (Support-Chat)', () => {
  it('zeigt die Textpille auf breiten Schirmen', () => {
    useEmptyChat();
    setViewportWidth(1280);
    renderWithProviders(<FeedbackWidget variant="text" />);
    expect(screen.getByRole('button', { name: /^Support$/ })).toBeInTheDocument();
  });

  // Tablets und Handys: die Pille überdeckt dort Bedienelemente am Rand — etwa
  // den Stop-Knopf des Chat-Composers —, ohne dass Platz zum Ausweichen bliebe.
  it('schrumpft die Textpille auf Tablet-Breite zum Icon', () => {
    useEmptyChat();
    setViewportWidth(820);
    renderWithProviders(<FeedbackWidget variant="text" />);
    expect(screen.getByRole('button', { name: 'Support öffnen' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Support$/ })).not.toBeInTheDocument();
  });

  it('nennt ungelesene Antworten am Knopf', async () => {
    useEmptyChat(2);
    setViewportWidth(1280);
    renderWithProviders(<FeedbackWidget variant="text" />);
    expect(
      await screen.findByRole('button', { name: 'Support öffnen, 2 neue Antworten' })
    ).toBeInTheDocument();
  });

  it('öffnet den Chat und sendet die Nachricht mit der aktuellen Seite', async () => {
    const captured: { body: { message?: string; pageContext?: { pathname?: string } } | null } = {
      body: null,
    };
    server.use(
      http.get(UNREAD, () => HttpResponse.json({ unread: 0 })),
      http.get(MESSAGES, () => HttpResponse.json({ messages: [] })),
      http.post(MESSAGES, async ({ request }) => {
        const sent = (await request.json()) as typeof captured.body;
        captured.body = sent;
        return HttpResponse.json({
          message: {
            id: 'm-1',
            role: 'user',
            body: sent?.message ?? '',
            createdAt: '2026-12-06T10:00:00.000Z',
            senderName: null,
            pageContext: null,
            attachmentId: null,
          },
        });
      })
    );
    setViewportWidth(1280);
    const { user } = renderWithProviders(<FeedbackWidget variant="text" />);

    await user.click(screen.getByRole('button', { name: /^Support$/ }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Ein Mensch aus dem Grünerator-Team antwortet dir hier.');
    expect(await screen.findByText('Wie können wir helfen?')).toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: 'Nachricht an den Support' }), 'Hallo');
    await user.click(screen.getByRole('button', { name: 'Senden' }));

    await waitFor(() => expect(captured.body?.message).toBe('Hallo'));
    expect(captured.body?.pageContext?.pathname).toBe('/');
    expect(await screen.findByText('Hallo')).toBeInTheDocument();
  });

  it('öffnet den Chat über den Link einer Benachrichtigung und zeigt die Antwort', async () => {
    server.use(
      http.get(UNREAD, () => HttpResponse.json({ unread: 1 })),
      http.get(MESSAGES, () => HttpResponse.json({ messages: [reply] }))
    );
    setViewportWidth(1280);
    const { container } = renderWithProviders(
      <FeedbackWidget variant="text" showLauncher={false} />,
      {
        route: '/?support=1',
      }
    );

    expect(await screen.findByText('Danke, wir schauen uns das an.')).toBeInTheDocument();
    expect(screen.getByText('Grünerator-Support')).toBeInTheDocument();
    expect(await axe(container.ownerDocument.body)).toHaveNoViolations();
  });
});
