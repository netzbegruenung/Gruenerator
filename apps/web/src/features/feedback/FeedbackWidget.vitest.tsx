import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { server } from '../../test/msw-server';
import { axe, renderWithProviders, screen, waitFor } from '../../test-utils';

import FeedbackWidget from './FeedbackWidget';

// In jsdom gibt es nichts zu zeichnen; der echte Aufruf würde nur Warnungen liefern.
vi.mock('modern-screenshot', () => ({ domToJpeg: () => Promise.resolve(null) }));

const toastError = vi.hoisted(() => vi.fn());
vi.mock('@gruenerator/ui', async (importOriginal) => {
  const actual = await importOriginal<{ toast: object }>();
  return { ...actual, toast: Object.assign(actual.toast, { error: toastError }) };
});

const THREADS = 'http://localhost/api/support/threads';
const UNREAD = 'http://localhost/api/support/unread';
const THREAD_ID = '7d3c3a2e-6c1e-4a0f-9a62-1f3b4e1c9d11';

const reply = {
  id: 'm-2',
  role: 'admin',
  body: 'Danke, wir schauen uns das an.',
  createdAt: '2026-12-06T10:05:00.000Z',
  senderName: null,
  pageContext: null,
  attachmentId: null,
};

const summary = {
  id: THREAD_ID,
  title: 'Export bricht ab',
  status: 'open',
  lastMessageAt: '2026-12-06T10:05:00.000Z',
  preview: 'Danke, wir schauen uns das an.',
  unread: true,
};

const originalWidth = window.innerWidth;

function setViewportWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
}

beforeAll(async () => {
  // Lazy in the widget; loaded here, or the first test waits for the whole chat code.
  await import('../support/SupportThread');
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
  // The import is large: on a loaded machine it takes longer than the default 10 s.
}, 60_000);

afterEach(() => {
  setViewportWidth(originalWidth);
  localStorage.clear();
});

function useEmptyChat(unread = 0) {
  server.use(
    http.get(UNREAD, () => HttpResponse.json({ unread })),
    http.get(THREADS, () => HttpResponse.json({ threads: [] }))
  );
}

describe('FeedbackWidget (Support)', () => {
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

  it('beginnt ohne Anliegen direkt ein neues und sendet es mit der aktuellen Seite', async () => {
    const captured: { body: { message?: string; pageContext?: { pathname?: string } } | null } = {
      body: null,
    };
    server.use(
      http.get(UNREAD, () => HttpResponse.json({ unread: 0 })),
      http.get(THREADS, () => HttpResponse.json({ threads: [] })),
      http.post(THREADS, async ({ request }) => {
        const sent = (await request.json()) as typeof captured.body;
        captured.body = sent;
        return HttpResponse.json({
          thread: { ...summary, title: 'Hallo', unread: false },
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
      }),
      http.get(`${THREADS}/${THREAD_ID}`, () =>
        HttpResponse.json({
          thread: { ...summary, title: 'Hallo', unread: false },
          messages: [
            {
              id: 'm-1',
              role: 'user',
              body: 'Hallo',
              createdAt: '2026-12-06T10:00:00.000Z',
              senderName: null,
              pageContext: null,
              attachmentId: null,
            },
          ],
        })
      )
    );
    setViewportWidth(1280);
    const { user } = renderWithProviders(<FeedbackWidget variant="text" />);

    await user.click(screen.getByRole('button', { name: /^Support$/ }));
    const dialog = await screen.findByRole('dialog');
    expect(await screen.findByText('Wie können wir helfen?')).toBeInTheDocument();
    expect(dialog).toHaveTextContent('Ein Mensch aus dem Grünerator-Team antwortet dir hier.');

    await user.type(screen.getByRole('textbox', { name: 'Nachricht an den Support' }), 'Hallo');
    await user.click(screen.getByRole('button', { name: 'Senden' }));

    await waitFor(() => expect(captured.body?.message).toBe('Hallo'));
    expect(captured.body?.pageContext?.pathname).toBe('/');
    expect(
      await screen.findByRole('button', { name: 'Anliegen als erledigt markieren' })
    ).toBeInTheDocument();
    expect(screen.getByText('Hallo', { selector: 'div' })).toBeInTheDocument();
  });

  // Ein abgelehnter Screenshot darf nicht still verschwinden: die Person liest den Grund.
  it('zeigt den Satz des Servers, wenn er die Nachricht ablehnt', async () => {
    const reason =
      'Der Screenshot konnte nicht mitgesendet werden. Entferne ihn und sende die Nachricht noch einmal.';
    server.use(
      http.get(UNREAD, () => HttpResponse.json({ unread: 0 })),
      http.get(THREADS, () => HttpResponse.json({ threads: [] })),
      http.post(THREADS, () =>
        HttpResponse.json({ success: false, message: reason }, { status: 400 })
      )
    );
    setViewportWidth(1280);
    const { user } = renderWithProviders(<FeedbackWidget variant="text" />);

    await user.click(screen.getByRole('button', { name: /^Support$/ }));
    await user.type(
      await screen.findByRole('textbox', { name: 'Nachricht an den Support' }),
      'diagramm'
    );
    await user.click(screen.getByRole('button', { name: 'Senden' }));

    await waitFor(() => expect(toastError).toHaveBeenCalledWith(reason));
  });

  it('listet die Anliegen und öffnet eines', async () => {
    server.use(
      http.get(UNREAD, () => HttpResponse.json({ unread: 1 })),
      http.get(THREADS, () =>
        HttpResponse.json({
          threads: [
            summary,
            { ...summary, id: 'old', title: 'Altes Problem', status: 'resolved', unread: false },
          ],
        })
      ),
      http.get(`${THREADS}/${THREAD_ID}`, () =>
        HttpResponse.json({ thread: { ...summary, unread: false }, messages: [reply] })
      )
    );
    setViewportWidth(1280);
    const { user } = renderWithProviders(<FeedbackWidget variant="text" />);

    await user.click(screen.getByRole('button', { name: /^Support/ }));
    expect(await screen.findByRole('button', { name: /Neues Anliegen/ })).toBeInTheDocument();
    expect(screen.getByText('Erledigt')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Export bricht ab/ }));
    expect(await screen.findByText('Danke, wir schauen uns das an.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Zurück zu deinen Anliegen' }));
    expect(await screen.findByText('Altes Problem')).toBeInTheDocument();
  });

  it('öffnet ein Anliegen über den Link einer Benachrichtigung und zeigt die Antwort', async () => {
    server.use(
      http.get(UNREAD, () => HttpResponse.json({ unread: 1 })),
      http.get(THREADS, () => HttpResponse.json({ threads: [summary] })),
      http.get(`${THREADS}/${THREAD_ID}`, () =>
        HttpResponse.json({ thread: { ...summary, unread: false }, messages: [reply] })
      )
    );
    setViewportWidth(1280);
    const { container } = renderWithProviders(
      <FeedbackWidget variant="text" showLauncher={false} />,
      { route: `/?support=${THREAD_ID}` }
    );

    expect(await screen.findByText('Danke, wir schauen uns das an.')).toBeInTheDocument();
    expect(screen.getByText('Grünerator-Support')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Export bricht ab' })).toBeInTheDocument();
    expect(await axe(container.ownerDocument.body)).toHaveNoViolations();
  });

  // WCAG 2.5.7: die Ecke des Knopfs lässt sich ohne Ziehen und ohne Pfeiltasten wählen.
  it('verschiebt den Support-Button über die Auswahl im Dialog', async () => {
    useEmptyChat();
    setViewportWidth(1280);
    const { user } = renderWithProviders(<FeedbackWidget variant="text" />);
    const launcher = screen.getByRole('button', { name: /^Support$/ });
    expect(launcher.style.bottom).toBe('1rem');

    await user.click(launcher);
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Support-Button anzeigen' }),
      'oben links'
    );
    expect(localStorage.getItem('feedback-launcher-corner')).toBe('top-left');

    // Solange der Dialog offen ist, steht der Knopf nicht auf der Seite.
    await user.keyboard('{Escape}');
    const moved = await screen.findByRole('button', { name: /^Support$/ });
    expect(moved.style.top).toBe('1rem');
    expect(moved.style.left).toBe('1rem');
  });
});
