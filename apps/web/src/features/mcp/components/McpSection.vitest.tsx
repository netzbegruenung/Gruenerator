/**
 * Bekannte Konnektoren (Bahn, Wetter, Rateo, …) sind seit 11/2026 Karten im
 * Verzeichnis wie jeder andere Dienst: „Verbinden" legt die Zeile an, danach
 * steht sie unter „Verbunden" mit Schalter und „Entfernen" — aber ohne URL,
 * Token oder Umbenennen, weil der Endpunkt in der Deploy-Umgebung liegt.
 */
import { MCP_SERVER_MENTIONS_QUERY_KEY } from '@gruenerator/chat';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';

import McpSection from './McpSection';

import { axe, renderWithProviders, userEvent } from '@/test-utils';

const API = 'http://localhost/api';

const RATEO_ENTRY = {
  name: 'rateo',
  title: 'Rateo',
  description: 'Anträge, Anfragen und Beschlüsse der Berliner Bezirksverordnetenversammlungen.',
  url: '',
  websiteUrl: null,
  authHint: 'none',
  authOptions: ['none'],
  recommended: true,
  category: 'Politik & Verwaltung',
  registryKey: 'rateo',
};

const RATEO_ROW = {
  id: '7a1b0000-0000-0000-0000-000000000000',
  name: 'Rateo',
  url: '',
  authType: 'none',
  hasToken: false,
  enabled: true,
  createdAt: '2026-11-11T00:00:00.000Z',
  updatedAt: '2026-11-11T00:00:00.000Z',
  description: RATEO_ENTRY.description,
  toolNames: null,
  managed: true,
  category: 'Politik & Verwaltung',
  registryKey: 'rateo',
};

function serve(servers: unknown[]) {
  const connected: string[] = [];
  server.use(
    http.get(`${API}/mcp/servers`, () => HttpResponse.json({ servers })),
    http.get(`${API}/mcp/servers/registry`, () =>
      HttpResponse.json({
        recommended: [RATEO_ENTRY],
        servers: [],
        nextCursor: null,
        oauthRedirectUri: null,
      })
    ),
    http.post(`${API}/mcp/servers/connect/:key`, ({ params }) => {
      connected.push(String(params.key));
      return HttpResponse.json({ server: RATEO_ROW });
    })
  );
  return connected;
}

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: API, authMode: 'cookie' }));
});

describe('McpSection — bekannte Konnektoren', () => {
  it('bietet Rateo als Karte an und verbindet über den Schlüssel, nicht über eine URL', async () => {
    const connected = serve([]);
    const { container } = renderWithProviders(<McpSection onSuccess={vi.fn()} onError={vi.fn()} />);

    const title = await screen.findByText('Rateo');
    await userEvent.click(
      within(title.closest('li') as HTMLElement).getByRole('button', { name: 'Verbinden' })
    );

    await waitFor(() => expect(connected).toEqual(['rateo']));
    expect(await axe(container)).toHaveNoViolations();
  });

  it('zeigt eine verbundene Rateo-Zeile unter „Verbunden" mit Schalter und Entfernen, ohne Karte', async () => {
    serve([RATEO_ROW]);
    renderWithProviders(<McpSection onSuccess={vi.fn()} onError={vi.fn()} />);

    await screen.findByText(RATEO_ROW.description);
    expect(screen.getAllByText('Rateo')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Verbinden' })).not.toBeInTheDocument();
    expect(screen.getByRole('switch')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Entfernen' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Neu verbinden' })).not.toBeInTheDocument();
  });

  it('setzt den Slot afterConnected zwischen „Verbunden" und „Dienste verbinden"', async () => {
    serve([RATEO_ROW]);
    renderWithProviders(
      <McpSection
        onSuccess={vi.fn()}
        onError={vi.fn()}
        afterConnected={<h2>Immer erlaubte Werkzeuge</h2>}
      />
    );

    await screen.findByText(RATEO_ROW.description);
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    const at = (name: string) => headings.indexOf(name);
    expect(at('Verbunden')).toBeGreaterThanOrEqual(0);
    expect(at('Immer erlaubte Werkzeuge')).toBe(at('Verbunden') + 1);
    expect(at('Dienste verbinden')).toBe(at('Verbunden') + 2);
  });

  it('setzt den Slot ans Ende, wenn nichts verbunden ist', async () => {
    serve([]);
    renderWithProviders(
      <McpSection
        onSuccess={vi.fn()}
        onError={vi.fn()}
        afterConnected={<h2>Immer erlaubte Werkzeuge</h2>}
      />
    );

    await screen.findByText('Rateo');
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings[0]).not.toBe('Immer erlaubte Werkzeuge');
    expect(headings.at(-1)).toBe('Immer erlaubte Werkzeuge');
  });
});

/**
 * Microsoft 365 und Google Workspace sind keine MCP-Server, sondern
 * Nango-Verbindungen, stehen aber im selben Verzeichnis unter „Sonstige". Für
 * alle, als experimentell markiert (Microsoft seit 16.11.2026, Google seit
 * 19.11.2026); Status kommt aus derselben Nutzer-Route wie der @connect-Picker.
 */
describe('McpSection — Microsoft 365', () => {
  const STATUS_URL = `${API}/connections/status`;

  function serveMicrosoft(providers: { provider: string; connected: boolean }[]) {
    serve([]);
    server.use(http.get(STATUS_URL, () => HttpResponse.json({ providers })));
  }

  const cardOf = async () =>
    (await screen.findByText('Microsoft 365')).closest('li') as HTMLElement;

  it('steht unter „Sonstige" mit „Verbinden" und dem Hinweis „Experimentell"', async () => {
    serveMicrosoft([{ provider: 'microsoft', connected: false }]);
    renderWithProviders(<McpSection onSuccess={vi.fn()} onError={vi.fn()} />);

    const card = await cardOf();
    const group = card.closest('ul')?.parentElement as HTMLElement;
    expect(within(group).getByRole('heading', { name: 'Sonstige' })).toBeInTheDocument();
    expect(within(card).getByText('Experimentell')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Verbinden' })).toBeInTheDocument();
  });

  it('zeigt verbunden „Trennen" statt „Verbinden"', async () => {
    serveMicrosoft([{ provider: 'microsoft', connected: true }]);
    renderWithProviders(<McpSection onSuccess={vi.fn()} onError={vi.fn()} />);

    const card = await cardOf();
    expect(await within(card).findByRole('button', { name: 'Trennen' })).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Verbinden' })).not.toBeInTheDocument();
  });

  it('fehlt, wenn der Server Microsoft nicht meldet', async () => {
    serveMicrosoft([]);
    renderWithProviders(<McpSection onSuccess={vi.fn()} onError={vi.fn()} />);

    await screen.findByText('Rateo');
    expect(screen.queryByText('Microsoft 365')).not.toBeInTheDocument();
  });

  it('zeigt Google Workspace als eigene Karte mit eigenem Status', async () => {
    serveMicrosoft([
      { provider: 'microsoft', connected: false },
      { provider: 'google', connected: true },
    ]);
    renderWithProviders(<McpSection onSuccess={vi.fn()} onError={vi.fn()} />);

    const google = (await screen.findByText('Google Workspace')).closest('li') as HTMLElement;
    expect(within(google).getByText('Experimentell')).toBeInTheDocument();
    expect(await within(google).findByRole('button', { name: 'Trennen' })).toBeInTheDocument();
    const microsoft = await cardOf();
    expect(within(microsoft).getByRole('button', { name: 'Verbinden' })).toBeInTheDocument();
  });
});

describe('McpSection — Kalender', () => {
  it.each([
    ['google-calendar', 'Google Kalender'],
    ['microsoft-calendar', 'Outlook-Kalender'],
  ])('lädt Termine und freie Zeiten für %s', async (provider, title) => {
    serve([]);
    const requested = vi.fn<(range: URLSearchParams) => void>();
    server.use(
      http.get(`${API}/connections/status`, () =>
        HttpResponse.json({ providers: [{ provider, connected: true }] })
      ),
      http.get(`${API}/connections/${provider}/calendar`, ({ request }) => {
        requested(new URL(request.url).searchParams);
        return HttpResponse.json({
          success: true,
          events: [
            {
              id: 'event-1',
              title: 'Testtermin',
              start: '2026-12-14T09:00:00.000Z',
              end: '2026-12-14T10:00:00.000Z',
              allDay: false,
            },
          ],
          free: [{ start: '2026-12-14T10:00:00.000Z', end: '2026-12-14T12:00:00.000Z' }],
        });
      })
    );
    const { user } = renderWithProviders(<McpSection onSuccess={vi.fn()} onError={vi.fn()} />);

    const card = (await screen.findByText(title)).closest('li') as HTMLElement;
    expect(requested).not.toHaveBeenCalled();
    await user.click(within(card).getByRole('button', { name: 'Termine und freie Zeiten laden' }));

    expect(await within(card).findByText('Testtermin')).toBeInTheDocument();
    expect(within(card).getByRole('heading', { name: 'Freie Zeitfenster' })).toBeInTheDocument();
    const [range] = requested.mock.calls[0];
    expect(Date.parse(range.get('end') ?? '')).toBeGreaterThan(
      Date.parse(range.get('start') ?? '')
    );
    expect(await axe(card.closest('ul') as HTMLElement)).toHaveNoViolations();
  });
});

/**
 * Den Werkzeug-Snapshot schreibt erst ein Verbindungsaufbau. Eine eigene Zeile
 * ohne Anmeldung zeigte deshalb keine Werkzeuge, bis jemand „Testen" klickte,
 * und die @-Liste im Chat kannte den neuen Server erst nach einem Remount.
 */
describe('McpSection — eigener Server ohne Snapshot', () => {
  const OWN_ROW = {
    id: '9c2d0000-0000-0000-0000-000000000000',
    name: 'Tally',
    url: 'https://mcp.example.org/mcp',
    authType: 'none',
    hasToken: false,
    enabled: true,
    createdAt: '2026-11-11T00:00:00.000Z',
    updatedAt: '2026-11-11T00:00:00.000Z',
    description: null,
    toolNames: null as string[] | null,
  };

  function serveOwn(row: typeof OWN_ROW) {
    const tested: string[] = [];
    let snapshot: string[] | null = row.toolNames;
    server.use(
      http.get(`${API}/mcp/servers`, () =>
        HttpResponse.json({ servers: [{ ...row, toolNames: snapshot }] })
      ),
      http.get(`${API}/mcp/servers/registry`, () =>
        HttpResponse.json({
          recommended: [],
          servers: [],
          nextCursor: null,
          oauthRedirectUri: null,
        })
      ),
      http.post(`${API}/mcp/servers/:id/test`, ({ params }) => {
        tested.push(String(params.id));
        snapshot = ['list_forms', 'create_form'];
        return HttpResponse.json({
          ok: true,
          toolCount: 2,
          toolNames: snapshot,
          error: null,
        });
      })
    );
    return tested;
  }

  it('testet sich einmal selbst, zeigt danach die Werkzeuge und frischt die @-Liste auf', async () => {
    const tested = serveOwn(OWN_ROW);
    const { queryClient } = renderWithProviders(
      <McpSection onSuccess={vi.fn()} onError={vi.fn()} />
    );
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    expect(await screen.findByText('list_forms')).toBeInTheDocument();
    expect(tested).toEqual([OWN_ROW.id]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: MCP_SERVER_MENTIONS_QUERY_KEY });
  });

  it('testet nicht, solange die Anmeldung fehlt', async () => {
    const tested = serveOwn({ ...OWN_ROW, authType: 'oauth' });
    renderWithProviders(<McpSection onSuccess={vi.fn()} onError={vi.fn()} />);

    await screen.findByText('Nicht autorisiert');
    expect(tested).toEqual([]);
  });
});

/**
 * Eigene Server und Treffer aus dem offenen Register kamen immer ohne
 * Anmeldung an: ein Server hinter OAuth oder Token (Cotlet/Nextcloud) lief in
 * HTTP 401, ohne dass man die Art umstellen konnte. Das Backend kann alle drei.
 */
describe('McpSection — Anmeldung für eigene Server', () => {
  const REGISTRY_HIT = {
    name: 'dev.cotlet/nextcloud',
    title: 'Nextcloud by Cotlet',
    description: null,
    url: 'https://cotlet.example/mcp/v1/nextcloud/connect',
    websiteUrl: null,
    authHint: 'none',
    recommended: false,
    category: null,
  };

  function serveForm(registryServers: unknown[] = [], detected: string | null = 'none') {
    const created: unknown[] = [];
    const probed: string[] = [];
    server.use(
      http.post(`${API}/mcp/servers/detect-auth`, async ({ request }) => {
        probed.push(((await request.json()) as { url: string }).url);
        return HttpResponse.json({
          authType: detected,
          message: detected ? null : 'Unter dieser URL antwortet kein MCP-Server (HTTP 404).',
        });
      }),
      http.get(`${API}/mcp/servers`, () => HttpResponse.json({ servers: [] })),
      http.get(`${API}/mcp/servers/registry`, () =>
        HttpResponse.json({
          recommended: [],
          servers: registryServers,
          nextCursor: null,
          oauthRedirectUri: 'http://localhost/api/mcp/oauth/callback',
        })
      ),
      http.post(`${API}/mcp/servers`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        created.push(body);
        return HttpResponse.json({
          server: {
            id: '5e1f0000-0000-0000-0000-000000000000',
            name: body.name,
            url: body.url,
            authType: body.authType,
            hasToken: body.authType === 'bearer',
            enabled: true,
            createdAt: '2026-12-03T00:00:00.000Z',
            updatedAt: '2026-12-03T00:00:00.000Z',
            description: null,
            toolNames: null,
          },
        });
      })
    );
    return { created, probed };
  }

  it('legt einen Server mit API-Token an, auch wenn die Erkennung „keine" meint', async () => {
    const { created, probed } = serveForm();
    const { container } = renderWithProviders(<McpSection onSuccess={vi.fn()} onError={vi.fn()} />);

    // Only the URL is asked first; „Weiter" opens the rest and names the server.
    await userEvent.type(await screen.findByLabelText('Server-URL'), 'https://mcp.example.org/mcp');
    await userEvent.click(screen.getByRole('button', { name: 'Weiter' }));
    expect(screen.getByLabelText('Name des Servers')).toHaveValue('Example');
    // The probe says „none"; the answer stands until „Ändern" opens the choice.
    expect(await screen.findByText('Keine Anmeldung nötig')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Ändern' }));
    await userEvent.click(screen.getByRole('radio', { name: 'API-Token' }));
    const submit = screen.getByRole('button', { name: 'MCP-Server hinzufügen' });
    expect(submit).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Dein API-Token'), 'geheim');
    await userEvent.click(submit);

    // Leaving the URL field probed it; the answer must not undo the choice.
    expect(probed).toEqual(['https://mcp.example.org/mcp']);
    await waitFor(() =>
      expect(created).toEqual([
        expect.objectContaining({
          name: 'Example',
          authType: 'bearer',
          token: 'geheim',
          oauthClientId: null,
        }),
      ])
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('erkennt die Anmeldung eines Treffers aus dem offenen Register und wählt sie vor', async () => {
    const { probed } = serveForm([REGISTRY_HIT], 'bearer');
    renderWithProviders(<McpSection onSuccess={vi.fn()} onError={vi.fn()} />);

    const title = await screen.findByText('Nextcloud by Cotlet');
    await userEvent.click(
      within(title.closest('li') ?? document.body).getByRole('button', { name: 'Verbinden' })
    );

    expect(await screen.findByText('API-Token nötig')).toBeInTheDocument();
    expect(screen.getByLabelText('Dein API-Token')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ändern' })).toBeInTheDocument();
    expect(probed).toEqual([REGISTRY_HIT.url]);
    expect(screen.getByLabelText('Server-URL')).toHaveValue(REGISTRY_HIT.url);
  });

  it('sagt, warum nichts erkannt wurde, und lässt die Auswahl stehen', async () => {
    serveForm([], null);
    renderWithProviders(<McpSection onSuccess={vi.fn()} onError={vi.fn()} />);

    await userEvent.type(await screen.findByLabelText('Server-URL'), 'https://falsch.example.org');
    await userEvent.tab();

    expect(await screen.findByText(/Nicht erkannt: .*HTTP 404/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Keine' })).toBeChecked();
  });
});
