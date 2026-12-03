/**
 * Die Übersicht eines Systemnotebooks: eigene Route neben dem Chat, dieselbe
 * Glas-Pille wie Chat | Arbeiten, und ein Klick auf ein Thema landet gefiltert
 * im Chat. Der Endpunkt kommt aus MSW.
 */
import { type NotebookOverviewResponse, type PollData } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '../../../../stores/authStore';
import { server } from '../../../../test/msw-server';
import {
  axe,
  fireEvent,
  renderWithProviders,
  screen,
  waitFor,
  within,
} from '../../../../test-utils';
import useNotebookStore from '../../stores/notebookStore';

vi.mock('../../../../components/common/LoginRequired/withAuthRequired', () => ({
  default: <P,>(Component: P) => Component,
}));

const { default: NotebookOverviewPage } = await import('./NotebookOverviewPage');

const ENDPOINT = (id: string) => `http://localhost/api/auth/notebook/collections/${id}/overview`;
const POLLS_ENDPOINT = 'http://localhost/api/monitor/polls';
const pollParliaments: string[] = [];

function polls(): PollData {
  return {
    polls: [
      { institute: 'INSA', date: '2026-09-28', parties: { GRÜNE: 7 } },
      { institute: 'Infratest', date: '2026-09-14', parties: { GRÜNE: 6 } },
    ],
    lastElection: null,
    average: { SPD: 24.1, GRÜNE: 6.8 },
    scrapedAt: '2026-10-01T00:00:00Z',
    trend: {
      GRÜNE: [
        { date: '2026-09-01', value: 6.1 },
        { date: '2026-09-15', value: 6.5 },
        { date: '2026-09-29', value: 6.8 },
      ],
    },
    diffs: { GRÜNE: 0.4 },
  };
}

function overview(patch: Partial<NotebookOverviewResponse> = {}): NotebookOverviewResponse {
  return {
    collectionId: 'mecklenburg-vorpommern-system',
    computedAt: new Date().toISOString(),
    totals: {
      documents: 1548,
      undated: 326,
      last30Days: 26,
      previous30Days: 13,
      firstPublished: '2021-09-28',
      lastPublished: '2026-09-25',
    },
    monthly: [
      { month: '2026-08', count: 16, topTopic: 'klima' },
      { month: '2026-09', count: 23, topTopic: 'digital' },
    ],
    topics: [
      { topic: 'klima', count: 167, share: 0.14, trend: 'flat', baselineShare: 0.2 },
      { topic: 'sicherheit', count: 98, share: 0.08, trend: 'up', baselineShare: 0.07 },
    ],
    persons: [{ person: 'Werner Graf', count: 337, recentCount: 28 }],
    contentTypes: [
      { value: 'presse', label: 'Pressemitteilung', count: 1047 },
      { value: 'beschluss', label: 'Beschluss/Resolution', count: 223 },
    ],
    sources: [],
    recent: [
      {
        id: '1',
        collectionId: 'mecklenburg-vorpommern-system',
        collectionName: 'Grüne MV',
        title: 'Mehr Busse für Vorpommern',
        snippet: null,
        url: 'https://gruene-mv.de/busse',
        publishedAt: new Date().toISOString(),
        sourceLabel: 'Grüne MV Presse',
        contentTypeLabel: 'Pressemitteilung',
        themes: ['mobilitaet'],
      },
    ],
    instagram: [
      {
        id: 'ig-1',
        url: 'https://www.instagram.com/p/DAbc123/',
        caption: 'Mehr Busse für Vorpommern! Heute im Landtag.',
        publishedAt: new Date().toISOString(),
        imagePath: '/lv-social/images/DAbc123.webp',
        account: 'gruenemv',
      },
      {
        id: 'ig-2',
        url: 'https://www.instagram.com/p/DXyz789/',
        caption: 'Sommerfest in Rostock',
        publishedAt: null,
        imagePath: null,
        account: 'gruenemv',
      },
    ],
    terms: {
      documents: 1200,
      words: [
        { word: 'radweg', count: 140 },
        { word: 'landtag', count: 90 },
      ],
      rising: [{ word: 'wasserstoff', count: 60, recentCount: 24 }],
      signature: [{ word: 'ostsee', count: 48, lift: 6.2 }],
    },
    ...patch,
  };
}

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});
beforeEach(() => {
  // The hook keeps the last overview per notebook; each test answers for itself.
  localStorage.clear();
  useNotebookStore.setState({ activeFilters: {} });
  // Not an admin unless a test says so: Wrapped is admin only for now.
  useAuthStore.setState({ user: { id: 'u', is_admin: false } as never });
  pollParliaments.length = 0;
  server.use(
    http.get(POLLS_ENDPOINT, ({ request }) => {
      pollParliaments.push(new URL(request.url).searchParams.get('parliament') ?? '');
      return HttpResponse.json(polls());
    })
  );
});
afterEach(() => server.resetHandlers());

function Where() {
  return <div data-testid="chat">{useLocation().pathname}</div>;
}

function renderAt(route: string) {
  return renderWithProviders(
    <Routes>
      <Route path="/notebooks/:idOrSlug/uebersicht" element={<NotebookOverviewPage />} />
      <Route path="/notebooks/:idOrSlug" element={<Where />} />
    </Routes>,
    { route }
  );
}

describe('NotebookOverviewPage', () => {
  it('shows the Chat | Übersicht pill with Übersicht active', async () => {
    server.use(
      http.get(ENDPOINT('mecklenburg-vorpommern-system'), () => HttpResponse.json(overview()))
    );
    renderAt('/notebooks/mecklenburg-vorpommern/uebersicht');

    const tabs = within(screen.getByRole('navigation', { name: 'Notebook-Bereiche' }));
    expect(tabs.getByRole('link', { name: 'Übersicht' })).toHaveAttribute('aria-current', 'page');
    expect(tabs.getByRole('link', { name: 'Chat' })).toHaveAttribute(
      'href',
      '/notebooks/mecklenburg-vorpommern'
    );
  });

  it('links the Wrapped story only when the edition has one for this LV', async () => {
    // Wrapped is admin only for now (adminToolsGate).
    useAuthStore.setState({ user: { id: 'u', is_admin: true } as never });
    const index = (stories: Array<{ lvId: string; name: string }>) => ({
      edition: '2026',
      from: '2026-01-01',
      to: '2026-12-01',
      usageFrom: '2026-07-24',
      platform: null,
      stories,
    });
    server.use(
      http.get(ENDPOINT('mecklenburg-vorpommern-system'), () => HttpResponse.json(overview())),
      http.get('http://localhost/api/wrapped', () =>
        HttpResponse.json(index([{ lvId: 'mecklenburg-vorpommern', name: 'Grüne MV' }]))
      )
    );
    renderAt('/notebooks/mecklenburg-vorpommern/uebersicht');

    expect(await screen.findByRole('link', { name: /Wrapped 2026 ansehen/ })).toHaveAttribute(
      'href',
      '/wrapped/mecklenburg-vorpommern'
    );
  });

  it('hides the Wrapped link from everyone but instance admins for now', async () => {
    const asked = vi.fn();
    server.use(
      http.get(ENDPOINT('mecklenburg-vorpommern-system'), () => HttpResponse.json(overview())),
      http.get('http://localhost/api/wrapped', () => {
        asked();
        return HttpResponse.json({}, { status: 403 });
      })
    );
    renderAt('/notebooks/mecklenburg-vorpommern/uebersicht');

    expect(await screen.findByRole('heading', { name: 'Aktivität' })).toBeVisible();
    expect(screen.queryByRole('link', { name: /Wrapped/ })).toBeNull();
    expect(asked).not.toHaveBeenCalled();
  });

  it('renders the exact figures, without an agents card', async () => {
    server.use(
      http.get(ENDPOINT('mecklenburg-vorpommern-system'), () => HttpResponse.json(overview()))
    );
    renderAt('/notebooks/mecklenburg-vorpommern/uebersicht');

    expect(await screen.findByRole('heading', { name: 'Aktivität' })).toBeVisible();
    expect(screen.getByText('davon 326 ohne Datum')).toBeVisible();
    expect(screen.getByText('+13 gegenüber den 30 Tagen davor')).toBeVisible();
    expect(screen.getByText('Mehr Busse für Vorpommern')).toBeVisible();
    expect(screen.getByText('Durchschnitt aller Landesverbände')).toBeVisible();
    // Recipes are picked in the composer now; the overview offers no agents.
    expect(screen.queryByRole('heading', { name: 'Agents' })).not.toBeInTheDocument();
  });

  it('shows the Land poll and links the card to its trend page', async () => {
    server.use(
      http.get(ENDPOINT('mecklenburg-vorpommern-system'), () => HttpResponse.json(overview()))
    );
    renderAt('/notebooks/mecklenburg-vorpommern/uebersicht');

    const card = within(
      (await screen.findByRole('heading', { name: 'Umfragen Mecklenburg-Vorpommern' })).closest(
        'section'
      )!
    );
    expect(card.getByText('6,8%')).toBeVisible();
    expect(card.getByText('+0,4')).toBeVisible();
    expect(card.getByRole('link', { name: 'Zum Umfragetrend' })).toHaveAttribute(
      'href',
      '/umfragen/mecklenburg-vorpommern'
    );
    expect(pollParliaments).toEqual(['mecklenburg-vorpommern']);
  });

  it('shows keywords with their coverage while a re-tag is still running', async () => {
    server.use(
      http.get(ENDPOINT('mecklenburg-vorpommern-system'), () => HttpResponse.json(overview()))
    );
    renderAt('/notebooks/mecklenburg-vorpommern/uebersicht');

    const card = within(
      (await screen.findByRole('heading', { name: 'Begriffe' })).closest('section')!
    );
    expect(card.getByText('Häufigste Schlagwörter aus 1.200 von 1.548 Dokumenten')).toBeVisible();
    expect(card.getByText('Radweg')).toBeVisible();
    expect(card.getByRole('heading', { name: 'Im Aufwind' })).toBeVisible();
    expect(card.getByText('Wasserstoff')).toBeVisible();
    expect(card.getByRole('heading', { name: 'Typisch hier' })).toBeVisible();
    expect(card.getByText('Ostsee')).toBeVisible();
    expect(card.getByText('6,2×')).toBeVisible();
  });

  it('opens the chat filtered to a clicked topic', async () => {
    server.use(
      http.get(ENDPOINT('mecklenburg-vorpommern-system'), () => HttpResponse.json(overview()))
    );
    const { user } = renderAt('/notebooks/mecklenburg-vorpommern/uebersicht');

    await user.click(await screen.findByRole('button', { name: /^Sicherheit im Aufwind: 8 %/ }));

    expect(screen.getByTestId('chat')).toHaveTextContent('/notebooks/mecklenburg-vorpommern');
    expect(useNotebookStore.getState().activeFilters['mecklenburg-vorpommern-system']).toEqual({
      themes: ['sicherheit'],
    });
  });

  it('hides empty sections instead of drawing empty cards', async () => {
    server.use(
      http.get(ENDPOINT('kommunalwiki-system'), () =>
        HttpResponse.json(
          overview({
            collectionId: 'kommunalwiki-system',
            persons: [],
            recent: [],
            instagram: [],
            topics: [],
            terms: null,
          })
        )
      )
    );
    renderAt('/notebooks/kommunalwiki/uebersicht');

    expect(await screen.findByRole('heading', { name: 'Aktivität' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Köpfe' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Themenprofil' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Begriffe' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Agents' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Neu auf Instagram' })).not.toBeInTheDocument();
    // Kein Landesverband, also keine Sonntagsfrage.
    expect(screen.queryByRole('heading', { name: /^Umfragen/ })).not.toBeInTheDocument();
    expect(pollParliaments).toEqual([]);
  });

  it('shows the Instagram posts with their self-hosted images', async () => {
    server.use(
      http.get(ENDPOINT('mecklenburg-vorpommern-system'), () => HttpResponse.json(overview()))
    );
    const { container } = renderAt('/notebooks/mecklenburg-vorpommern/uebersicht');

    const card = within(
      (await screen.findByRole('heading', { name: 'Neu auf Instagram' })).closest('section')!
    );
    const links = card.getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      'https://www.instagram.com/p/DAbc123/',
      'https://www.instagram.com/p/DXyz789/',
    ]);
    expect(links[0]).toHaveAttribute('target', '_blank');
    expect(links[0]).toHaveAccessibleName(/Mehr Busse für Vorpommern/);

    // The post without an image renders text only; a failed image disappears.
    const images = container.querySelectorAll('section img');
    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute('src', '/api/lv-social/images/DAbc123.webp');
    fireEvent.error(images[0]!);
    expect(container.querySelectorAll('section img')).toHaveLength(0);
  });

  it('offers a retry when the overview fails', async () => {
    server.use(
      http.get(ENDPOINT('mecklenburg-vorpommern-system'), () =>
        HttpResponse.json({ error: 'overview_failed' }, { status: 500 })
      )
    );
    renderAt('/notebooks/mecklenburg-vorpommern/uebersicht');

    expect(await screen.findByText('Die Übersicht konnte nicht geladen werden.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Erneut versuchen' })).toBeVisible();
  });

  it('sends unknown notebooks back to their chat route', () => {
    renderAt('/notebooks/meine-notizen-a1b2c3/uebersicht');
    expect(screen.getByTestId('chat')).toHaveTextContent('/notebooks/meine-notizen-a1b2c3');
  });

  it('has no axe violations', async () => {
    server.use(
      http.get(ENDPOINT('mecklenburg-vorpommern-system'), () => HttpResponse.json(overview()))
    );
    const { container } = renderAt('/notebooks/mecklenburg-vorpommern/uebersicht');
    await screen.findByRole('heading', { name: 'Aktivität' });
    await waitFor(async () => expect(await axe(container)).toHaveNoViolations());
  });
});
