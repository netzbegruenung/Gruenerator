import { readFileSync } from 'node:fs';

import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders } from '../../../test-utils';

import { MonitorBriefingContent } from './MonitorBriefingPage';

const API = 'http://localhost/api/monitor';
const FRIENDS = 'http://localhost/api/friends';

const article = (i: number, title: string, primaryTopic: string | null = null) => ({
  url: `https://example.org/${i}`,
  title,
  source: 'Tagesschau',
  publishedAt: new Date(Date.now() - (i + 1) * 3600e3).toISOString(),
  excerpt: '',
  locale: 'de',
  topics: {},
  primaryTopic,
});

const snapshot = {
  id: 'snap-1',
  createdAt: '2026-11-06T22:40:00.000Z',
  topics: [
    { topic: 'sicherheit', score: 1, articleCount: 143, topArticles: [] },
    { topic: 'europa', score: 1, articleCount: 413, topArticles: [] },
  ],
  keywords: [
    { keyword: 'trump', count: 123, topic: null },
    { keyword: 'aigner', count: 65, topic: null },
  ],
  socialTrends: [
    { rank: 2, name: '#firstdates', url: 'https://x.com/search?q=firstdates' },
    { rank: 1, name: 'Ilse Aigner', url: 'https://x.com/search?q=Aigner' },
  ],
  totalArticles: 1179,
  sources: Array.from({ length: 46 }, (_, i) => `Quelle ${i}`),
  articlesByLocale: { de: 1179, at: 0 },
};

const greens = [
  article(1, 'Claudia Roth im Antisemitismus-Streit', 'justiz'),
  article(2, 'Grüne fordern Klimageld', 'justiz'),
  article(3, 'Grüne klagen gegen das Wahlrecht', 'justiz'),
  article(4, 'Özdemir will Pflichtjahr', 'bildung'),
  article(5, 'Grüne im Umfragetief'),
];

const lvArticle = {
  title: 'Bündnisgrüne für Rechenzentrumseuro',
  sourceUrl: 'https://gruene-brandenburg.de/pm',
  sourceGroupId: 'landesverbaende',
  sourceName: 'Grüne Brandenburg',
  excerpt: null,
  landesverband: 'BB',
  collection: 'landesverbaende_documents',
  eventType: 'stored',
  publishedAt: new Date(Date.now() - 14 * 3600e3).toISOString(),
  indexedAt: new Date().toISOString(),
  syncRunUrl: null,
};

function serve(greensArticles = greens) {
  server.use(
    http.get(`${API}/latest`, () => HttpResponse.json(snapshot)),
    http.get(`${API}/entities/:id`, ({ params }) =>
      HttpResponse.json({
        entity: { id: params.id, label: 'Die Grünen' },
        count: greensArticles.length,
        sources: ['Tagesschau'],
        articles: greensArticles,
      })
    ),
    http.get(`${API}/keyword-articles`, () =>
      HttpResponse.json({
        keywords: ['aigner'],
        articles: [1, 2, 3, 4, 5].map((i) => ({
          ...article(i, `Meldung ${i}`),
          matchedKeywords: ['aigner'],
        })),
      })
    ),
    http.get(`${API}/what-happened`, () =>
      HttpResponse.json({
        days: [{ date: '2026-11-06', counts: { stored: 1, updated: 0 }, articles: [lvArticle] }],
        totalCount: 1,
        sourceGroups: ['landesverbaende'],
        landesverbaende: ['BB'],
      })
    )
  );
}

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

afterEach(() => {
  server.resetHandlers();
  // Die Monitor-Hooks legen ihre letzte Antwort in localStorage ab; jsdom behält sie über Tests hinweg.
  localStorage.clear();
});

const friend = (id: string) => ({
  id,
  threadId: null,
  slugSuffix: null,
  threadTitle: null,
  unread: false,
  lastMessageAt: null,
  proactive: true,
  pausedReason: null,
});
const friendSettings = {
  proactive: true,
  email: false,
  runHour: null,
  tone: 'locker',
  readBoards: true,
  readCalendar: false,
  cloudFolders: [],
  connectorId: null,
  pausedReason: null,
};

function serveFriends(ids = ['assistenz', 'social']) {
  server.use(
    http.get(FRIENDS, () => HttpResponse.json({ friends: ids.map(friend) })),
    http.get(`${FRIENDS}/assistenz/settings`, () =>
      HttpResponse.json({
        ...friendSettings,
        friendId: 'assistenz',
        push: true,
        weekdays: [1, 2, 3, 4, 5],
        lagebild: true,
        partyNews: true,
        recap: true,
      })
    ),
    http.get(`${FRIENDS}/social/settings`, () =>
      HttpResponse.json({
        ...friendSettings,
        sharepic: false,
        anniversaries: true,
        landesverband: null,
        platforms: ['instagram'],
        postsFor: null,
        account: null,
      })
    ),
    http.get(`${FRIENDS}/:id/latest`, () => HttpResponse.json({ today: null, latest: null })),
    http.post(`${FRIENDS}/:id/thread`, ({ params }) =>
      HttpResponse.json({
        threadId: `t-${String(params.id)}`,
        slugSuffix: 'abc123',
        threadTitle: String(params.id),
      })
    )
  );
}

beforeEach(() => serveFriends());

/** Die aufgeklappte Karte und der Chat, in den ihr Knopf führt. */
function ChatProbe() {
  return <span data-testid="chat">{useLocation().pathname}</span>;
}
const renderWithChat = (route: string) =>
  renderWithProviders(
    <Routes>
      <Route path="/friends" element={<MonitorBriefingContent />} />
      <Route path="/chat/:slug" element={<ChatProbe />} />
    </Routes>,
    { route }
  );
const cardOf = async (name: string) =>
  within((await screen.findByRole('button', { name })).closest('section')!);

describe('MonitorBriefingPage', () => {
  it('heißt „Grünerator Friends“ und zeigt weder Leitsatz noch Stand', async () => {
    serve();
    renderWithProviders(<MonitorBriefingContent />, { route: '/friends' });

    expect(
      await screen.findByRole('heading', { name: 'Grünerator Friends', level: 1 })
    ).toBeVisible();
    await screen.findByRole('list', { name: 'Trends in Deutschland' });
    expect(await screen.findByRole('region', { name: 'Groala' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Soli' })).toBeVisible();
    expect(screen.queryByText(/die Nachrichten\./)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Stand /)).not.toBeInTheDocument();
  });

  it.each([
    [
      'Themen',
      'Groala dazu fragen',
      'assistenz',
      'Was steckt hinter den Meldungen zu Europa/Außen und Sicherheit von heute?',
    ],
    [
      'Keywords',
      'Mit Soli posten',
      'social',
      'Mach mir einen Vorschlag für einen Post zu trump oder aigner.',
    ],
  ])(
    '„%s“: die offene Karte führt mit einem Entwurf in den Chat',
    async (title, label, who, draft) => {
      serve();
      const user = userEvent.setup();
      renderWithChat('/friends');
      const card = await cardOf(title);
      await screen.findByRole('region', { name: 'Groala' });
      expect(card.queryByRole('button', { name: label })).not.toBeInTheDocument();
      await screen.findByText('trump');
      await user.click(card.getByRole('button', { name: title }));
      await user.click(card.getByRole('button', { name: label }));

      expect(await screen.findByTestId('chat')).toHaveTextContent(`/chat/${who}-abc123`);
      const saved = Object.keys(localStorage).find((key) => key.includes(`t-${who}`));
      expect(localStorage.getItem(saved ?? '')).toContain(draft);
    }
  );

  it('bietet den Knopf nicht an, wenn der Friend fehlt oder die Karte leer ist', async () => {
    serve([]);
    serveFriends(['assistenz']);
    renderWithProviders(<MonitorBriefingContent />, { route: '/friends?karte=keywords' });
    await screen.findByRole('region', { name: 'Groala' });
    await screen.findByText('trump');
    expect(screen.queryByRole('button', { name: 'Mit Soli posten' })).not.toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole('button', { name: 'Über die Grünen' }));
    expect(screen.getByText(/Keine Berichte über die Grünen/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Groala dazu fragen' })).not.toBeInTheDocument();
  });

  it('behält alle sechs Karten, wenn die Friends ausfallen', async () => {
    serve();
    server.use(http.get(FRIENDS, () => new HttpResponse(null, { status: 500 })));
    renderWithProviders(<MonitorBriefingContent />, { route: '/friends' });
    expect(await screen.findByText('Groala ist gerade nicht erreichbar.')).toBeInTheDocument();
    expect(screen.getByText('Soli ist gerade nicht erreichbar.')).toBeInTheDocument();
    for (const name of [
      'Themen',
      'Keywords',
      'X-Trends',
      'Heute wichtig',
      'Über die Grünen',
      'Landesverbände',
    ]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('shows two headlines per news card and the rest once it is open', async () => {
    serve();
    const user = userEvent.setup();
    renderWithProviders(<MonitorBriefingContent />, { route: '/friends' });

    const toggle = await screen.findByRole('button', { name: 'Heute wichtig' });
    const body = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    expect(body).not.toBeNull();
    expect(await within(body!).findAllByRole('link')).toHaveLength(2);

    expect(screen.queryByRole('button', { name: 'Mehr' })).not.toBeInTheDocument();
    await user.click(toggle);
    expect(within(body!).getAllByRole('link')).toHaveLength(5);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    // Nur eine Karte zur Zeit.
    await user.click(screen.getByRole('button', { name: 'Keywords' }));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens the card named in the URL — /wissen links straight into the keywords', async () => {
    serve();
    renderWithProviders(<MonitorBriefingContent />, { route: '/friends?karte=keywords' });

    expect(await screen.findByRole('button', { name: 'Keywords' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
  });

  it('orders the X trends by rank', async () => {
    serve();
    renderWithProviders(<MonitorBriefingContent />, { route: '/friends' });

    const list = await screen.findByRole('list', { name: 'Trends in Deutschland' });
    const links = within(list).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['Ilse Aigner', '#firstdates']);
  });

  it('lists the Landesverband posts in Germany and drops the card in Austria', async () => {
    serve();
    const { unmount } = renderWithProviders(<MonitorBriefingContent />, { route: '/friends' });
    expect(await screen.findByText('Bündnisgrüne für Rechenzentrumseuro')).toBeInTheDocument();
    unmount();

    serve();
    renderWithProviders(<MonitorBriefingContent />, { route: '/friends?locale=at' });
    expect(await screen.findByRole('list', { name: 'Trends in Österreich' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Landesverbände' })).not.toBeInTheDocument();
  });

  it('holds the cards with skeletons while loading', async () => {
    const never = () => new Promise<never>(() => {});
    server.use(
      http.get(FRIENDS, never),
      http.get(`${API}/latest`, never),
      http.get(`${API}/entities/:id`, never),
      http.get(`${API}/keyword-articles`, never),
      http.get(`${API}/what-happened`, never)
    );
    const { container } = renderWithProviders(<MonitorBriefingContent />, { route: '/friends' });

    expect(
      await screen.findByRole('heading', { name: 'Grünerator Friends', level: 1 })
    ).toBeVisible();
    expect(container.querySelectorAll('section[aria-busy="true"]')).toHaveLength(6 + 2);
  });

  it('gliedert die Seite nach Friend: Lage bei Groala, Keywords und Trends bei Soli', async () => {
    serve();
    renderWithProviders(<MonitorBriefingContent />, { route: '/friends' });
    const cards = async (name: string) =>
      within(await screen.findByRole('region', { name }))
        .getAllByRole('button', { expanded: false })
        .map((b) => b.textContent);
    await screen.findByRole('region', { name: 'Nachrichten von Soli' });
    await screen.findByRole('region', { name: 'Nachrichten von Groala' });
    expect(await cards('Groala')).toEqual([
      'Anpassen',
      'Themen',
      'Heute wichtig',
      'Über die Grünen',
      'Landesverbände',
    ]);
    expect(await cards('Soli')).toEqual(['Anpassen', 'Keywords', 'X-Trends']);
  });

  it('zeigt die Zweige am Rand nur bundesweit, nicht in der Land-Ansicht', async () => {
    const { container, unmount } = renderWithProviders(<MonitorBriefingContent />, {
      route: '/friends',
    });
    await screen.findByRole('heading', { level: 1 });
    expect(container.querySelector('.friend-twigs')).not.toBeNull();
    unmount();
    serveLand(landBriefing('nordrhein-westfalen'));
    const land = renderWithProviders(<MonitorBriefingContent />, {
      route: '/friends?land=nordrhein-westfalen',
    });
    await screen.findByText(/die Nachrichten in NRW\./);
    expect(land.container.querySelector('.friend-twigs')).toBeNull();
  });

  it('has no axe violations', async () => {
    serve();
    const { container } = renderWithProviders(<MonitorBriefingContent />, { route: '/friends' });
    await screen.findByRole('region', { name: 'Groala' });
    await screen.findByRole('region', { name: 'Soli' });
    await screen.findByText('trump');
    expect(await axe(container)).toHaveNoViolations();
  });
});

const landBriefing = (land: string, overrides: Record<string, unknown> = {}) => ({
  land,
  createdAt: '2026-11-25T16:30:00.000Z',
  totalArticles: 70,
  classifiedArticles: 14,
  sources: ['WDR', 'Kölner Stadt-Anzeiger', 'Rheinische Post'],
  topics: [
    { topic: 'bildung', score: 2, articleCount: 4, topArticles: [] },
    { topic: 'sicherheit', score: 1, articleCount: 2, topArticles: [] },
  ],
  keywords: [
    { keyword: 'haushalt', count: 6, topic: null },
    { keyword: 'pflege', count: 4, topic: null },
  ],
  important: [1, 2, 3, 4].map((i) => article(i, `Haushaltswoche ${i}`)),
  greens: [article(5, 'Grüne in NRW schicken Sönke Wortmann zur Bundesversammlung')],
  poll: {
    polls: [{ institute: 'Infratest dimap', date: '2026-11-12', parties: {} }],
    lastElection: null,
    average: {
      CDU: 29.3,
      AfD: 18.7,
      GRÜNE: 16.9,
      SPD: 16.2,
      'DIE LINKE': 7.5,
      FDP: 3.2,
      Sonstige: 8.2,
    },
    scrapedAt: '2026-11-25T16:00:00.000Z',
  },
  landesverband: [{ ...lvArticle, landesverband: 'NRW', title: 'Neubaur ist Spitzenkandidatin' }],
  landtag: [
    {
      title: 'Pflegereform und Sozialraumbudget',
      url: 'https://landtag.nrw.de/a.pdf',
      docType: 'Antrag auf Aktuelle Stunde',
      parties: ['SPD'],
      documentNumber: '18/22231',
      publishedAt: '2026-11-23T12:00:00.000Z',
    },
  ],
  ...overrides,
});

function serveLand(body: ReturnType<typeof landBriefing>) {
  server.use(http.get(`${API}/land/:land`, () => HttpResponse.json(body)));
}

describe('MonitorBriefingPage — Land view (?land=)', () => {
  it('names the Land in title and lead, and only counts topics with three articles', async () => {
    serveLand(landBriefing('nordrhein-westfalen'));
    renderWithProviders(<MonitorBriefingContent />, {
      route: '/friends?land=nordrhein-westfalen',
    });

    expect(
      await screen.findByRole('heading', { name: 'Briefing Nordrhein-Westfalen', level: 1 })
    ).toBeVisible();
    expect(await screen.findByText(/die Nachrichten in NRW\./)).toHaveTextContent(
      'Heute bestimmt Bildung die Nachrichten in NRW. Über die Grünen gab es heute kaum Berichte.'
    );
    expect(screen.getByText(/^Stand \d\d:\d\d · 70 Artikel aus 3 Quellen$/)).toBeInTheDocument();
  });

  it('keeps three headlines and shows neither the Friends nor their buttons', async () => {
    serveLand(landBriefing('nordrhein-westfalen'));
    renderWithProviders(<MonitorBriefingContent />, {
      route: '/friends?land=nordrhein-westfalen&karte=themen',
    });
    const important = await cardOf('Heute wichtig');
    expect(await important.findAllByRole('link')).toHaveLength(3);
    expect(screen.queryByRole('region', { name: 'Groala' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Groala dazu fragen' })).not.toBeInTheDocument();
  });

  it('shows the poll in place of the X trends, Greens first in the accent', async () => {
    serveLand(landBriefing('nordrhein-westfalen'));
    renderWithProviders(<MonitorBriefingContent />, {
      route: '/friends?land=nordrhein-westfalen',
    });

    const toggle = await screen.findByRole('button', { name: 'Umfrage' });
    const body = document.getElementById(toggle.getAttribute('aria-controls') ?? '')!;
    expect(await within(body).findByText('GRÜNE')).toHaveClass('font-bold');
    expect(within(body).queryByText('Sonstige')).not.toBeInTheDocument();
    expect(within(body).getByText(/zuletzt Infratest dimap/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'X-Trends' })).not.toBeInTheDocument();
  });

  it('adds Landesverband and Landtag where the Land has them', async () => {
    serveLand(landBriefing('nordrhein-westfalen'));
    renderWithProviders(<MonitorBriefingContent />, {
      route: '/friends?land=nordrhein-westfalen',
    });

    expect(await screen.findByText('Neubaur ist Spitzenkandidatin')).toBeInTheDocument();
    expect(screen.getByText('Pflegereform und Sozialraumbudget')).toBeInTheDocument();
    expect(screen.getByText(/Antrag auf Aktuelle Stunde · SPD/)).toBeInTheDocument();
  });

  it('drops the cards a Land has no source for', async () => {
    serveLand(landBriefing('steiermark', { landesverband: null, landtag: null }));
    renderWithProviders(<MonitorBriefingContent />, { route: '/friends?land=steiermark' });

    expect(
      await screen.findByRole('heading', { name: 'Briefing Steiermark', level: 1 })
    ).toBeVisible();
    await screen.findByRole('button', { name: 'Heute wichtig' });
    expect(screen.queryByRole('button', { name: 'Landesverband' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Landtag' })).not.toBeInTheDocument();
  });

  it('falls back to the national view for an unknown Land', async () => {
    serve();
    renderWithProviders(<MonitorBriefingContent />, { route: '/friends?land=atlantis' });

    expect(
      await screen.findByRole('heading', { name: 'Grünerator Friends', level: 1 })
    ).toBeVisible();
  });

  it('has no axe violations', async () => {
    serveLand(landBriefing('nordrhein-westfalen'));
    const { container } = renderWithProviders(<MonitorBriefingContent />, {
      route: '/friends?land=nordrhein-westfalen',
    });
    await screen.findByText(/die Nachrichten in NRW\./);
    expect(await axe(container)).toHaveNoViolations();
  });
});

it('hält den Routen-Fallback leicht: keine Figuren und keine Einstellungen im Entry', () => {
  const source = readFileSync('src/features/monitor/briefing/BriefingSkeleton.tsx', 'utf8');
  const imports = [...source.matchAll(/from '([^']+)'/g)].map(([, from]) => from);
  expect(imports.filter((from) => /friends|settings/.test(from))).toEqual([
    '@/features/friends/FriendsTitle',
  ]);
});
