import { type Site, type SitePost } from '@gruenerator/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactElement } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

const api = vi.hoisted(() => ({
  siteBlog: {
    listSitePosts: vi.fn(),
    listSiteTerms: vi.fn(),
    createSitePost: vi.fn(),
    deleteSitePost: vi.fn(),
  },
}));

vi.mock('@gruenerator/shared/api', () => ({ getContractsClient: () => api }));
vi.mock('../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1' } }),
  // No host chat: the editor renders without the chat tab and Grünerieren.
  useSitesAssistant: () => null,
  // Outside the app: no native bar.
  useSitesNativeEditorBar: () => null,
  useSitesPaths: () => ({
    overview: '/sites',
    site: (handle: string) => `/sites/${handle}`,
    blog: (handle: string) => `/sites/${handle}/blog`,
    articleDocument: (documentId: string) => `/office/${documentId}?bereich=blog`,
  }),
}));
import { BlogPage } from './BlogPage';

const site = { id: 's1', subdomain: 'anna', is_published: true } as Site;
const props = { site, role: 'admin' as const, locale: 'de-DE' as const, publicOrigin: null };

const POST: SitePost = {
  id: 'p1',
  siteId: 's1',
  rev: 3,
  status: 'published',
  slug: 'radweg',
  title: 'Ein Radweg für die Altstadt',
  excerpt: 'Warum wir den Ring sicher machen.',
  body: { type: 'doc', content: [{ type: 'paragraph' }] },
  coverImage: '',
  coverImageFocus: null,
  authorName: 'Anna',
  metaDescription: '',
  categories: [{ slug: 'verkehr', name: 'Verkehr' }],
  tags: [{ slug: 'rad', name: 'Rad' }],
  publishedAt: '2026-12-01T10:00:00.000Z',
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  documentId: 'd1',
  hasUnpublishedChanges: false,
};

function Location() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
}

function renderPage(
  page: ReactElement,
  at = '/sites/anna/blog',
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
) {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[at]}>
        {page}
        <Location />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  api.siteBlog.listSitePosts.mockResolvedValue({
    status: 200,
    body: {
      posts: [
        POST,
        { ...POST, id: 'p2', status: 'draft', title: 'Entwurf zum Haushalt', publishedAt: null },
      ],
      siteIsPublished: true,
    },
  });
  api.siteBlog.listSiteTerms.mockResolvedValue({
    status: 200,
    body: {
      terms: [
        { id: 't1', kind: 'category', slug: 'verkehr', name: 'Verkehr', postCount: 1 },
        { id: 't2', kind: 'tag', slug: 'rad', name: 'Rad', postCount: 1 },
      ],
    },
  });
});

// The a11y lane exempts /sites/:handle/* (blog included) and points here.
describe('blog pages are accessible', () => {
  it('lists the articles', async () => {
    const { container } = renderPage(<BlogPage {...props} />);
    expect(await screen.findByText('Entwurf zum Haushalt')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('blog workspace', () => {
  it('filters by Alle, Offen and Live and keeps search for longer lists', async () => {
    renderPage(<BlogPage {...props} />);
    expect(await screen.findByText('Entwurf zum Haushalt')).toBeInTheDocument();
    const status = screen.getByLabelText('Status');
    expect(status).toHaveTextContent('AlleOffenLive');
    expect(screen.queryByRole('searchbox', { name: 'Artikel suchen' })).toBeNull();
  });

  it('shows the search from ten articles on', async () => {
    api.siteBlog.listSitePosts.mockResolvedValue({
      status: 200,
      body: {
        posts: Array.from({ length: 10 }, (_, i) => ({
          ...POST,
          id: `p${i}`,
          title: `Artikel ${i}`,
        })),
        siteIsPublished: true,
      },
    });
    renderPage(<BlogPage {...props} />);
    expect(await screen.findByRole('searchbox', { name: 'Artikel suchen' })).toBeInTheDocument();
  });

  it('offers the first article and the chat when there is none', async () => {
    api.siteBlog.listSitePosts.mockResolvedValue({
      status: 200,
      body: { posts: [], siteIsPublished: true },
    });
    const draftInChat = vi.fn();
    const { container } = renderPage(<BlogPage {...props} onDraftInChat={draftInChat} />);
    expect(await screen.findByRole('heading', { name: 'Noch keine Artikel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ersten Artikel schreiben' })).toBeInTheDocument();
    screen.getByRole('button', { name: 'Im Chat entwerfen' }).click();
    expect(draftInChat).toHaveBeenCalledOnce();
    expect(await axe(container)).toHaveNoViolations();
  });
});

const location = () => screen.getByTestId('location').textContent;

describe('der Artikel ist ein Dokument', () => {
  const created = { ...POST, id: 'p3', documentId: 'd3' };

  it('„Neuer Artikel“ öffnet /office/<docId>?bereich=blog; ein Doppelklick legt nur einen Artikel an', async () => {
    let answer: (value: unknown) => void = () => {};
    api.siteBlog.createSitePost.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    renderPage(<BlogPage {...props} />);
    await screen.findByText('Entwurf zum Haushalt');
    const button = screen.getByRole('button', { name: 'Neuer Artikel' });
    // Both clicks before anything re-rendered.
    button.click();
    button.click();
    await waitFor(() => expect(api.siteBlog.createSitePost).toHaveBeenCalled());
    answer({ status: 201, body: { post: created } });
    await waitFor(() => expect(location()).toBe('/office/d3?bereich=blog'));
    expect(api.siteBlog.createSitePost).toHaveBeenCalledOnce();
  });

  const cached = (keys: string[][]) => {
    const client = new QueryClient();
    for (const key of keys) client.setQueryData(key, []);
    const stale = () => keys.map((key) => client.getQueryState(key)?.isInvalidated);
    return { client, stale };
  };

  it('„Neuer Artikel“ lädt die Dokumentliste und „Zuletzt“ neu', async () => {
    api.siteBlog.createSitePost.mockResolvedValue({ status: 201, body: { post: created } });
    const { client, stale } = cached([
      ['documents', 'list'],
      ['content', 'recents'],
      ['recent-activity'],
    ]);
    renderPage(<BlogPage {...props} />, '/sites/anna/blog', client);
    await userEvent.click(await screen.findByRole('button', { name: 'Neuer Artikel' }));
    await waitFor(() => expect(stale()).toEqual([true, true, true]));
  });

  it('Löschen aus der Übersicht fragt den Artikel des Dokuments neu', async () => {
    api.siteBlog.deleteSitePost.mockResolvedValue({ status: 204, body: undefined });
    const { client, stale } = cached([['sites', 'post-of-document', 'd1']]);
    renderPage(<BlogPage {...props} />, '/sites/anna/blog', client);
    await userEvent.click(await screen.findByRole('button', { name: `Mehr zu: ${POST.title}` }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'In den Papierkorb' }));
    await userEvent.click(await screen.findByRole('button', { name: 'In den Papierkorb' }));
    await waitFor(() => expect(stale()).toEqual([true]));
  });

  it('gibt den Knopf nach einem Fehlschlag wieder frei', async () => {
    api.siteBlog.createSitePost.mockResolvedValue({
      status: 503,
      body: { error: 'Gerade nicht.' },
    });
    renderPage(<BlogPage {...props} />);
    await screen.findByText('Entwurf zum Haushalt');
    const button = screen.getByRole('button', { name: 'Neuer Artikel' });
    await userEvent.click(button);
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    await waitFor(() => expect(api.siteBlog.createSitePost).toHaveBeenCalledTimes(2));
    expect(location()).toBe('/sites/anna/blog');
  });

  it('führt aus der Liste zum Dokument', async () => {
    renderPage(<BlogPage {...props} />);
    expect(await screen.findByRole('link', { name: POST.title })).toHaveAttribute(
      'href',
      '/office/d1?bereich=blog'
    );
  });
});
