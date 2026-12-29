import { type Site, type SitePost } from '@gruenerator/contracts';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactElement, useState } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

const api = vi.hoisted(() => ({
  siteBlog: {
    listSitePosts: vi.fn(),
    getSitePost: vi.fn(),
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
    article: (handle: string, id: string) => `/sites/${handle}/blog/${id}`,
    articleDocument: (documentId: string) => `/office/${documentId}?bereich=blog`,
  }),
}));
// The body editor is Tiptap; its own tests cover it, here it only has to stand in the layout.
vi.mock('./ArticleBodyEditor', () => ({ default: () => <div>Text des Artikels</div> }));

import { ArticleEditorPage } from './ArticleEditorPage';
import { ArticleRoute } from './ArticleRoute';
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
  documentId: null,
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
  api.siteBlog.getSitePost.mockResolvedValue({ status: 200, body: { post: POST } });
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

// The a11y lane exempts /sites/:handle/* (blog and article included) and points here.
describe('blog pages are accessible', () => {
  it('lists the articles', async () => {
    const { container } = renderPage(<BlogPage {...props} />);
    expect(await screen.findByText('Entwurf zum Haushalt')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('edits one article', async () => {
    const { container } = renderPage(<ArticleEditorPage {...props} postId="p1" />);
    expect(await screen.findByText('Text des Artikels')).toBeInTheDocument();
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

  it('führt aus der Liste zum Dokument, ohne Dokument wie bisher zum Artikel', async () => {
    api.siteBlog.listSitePosts.mockResolvedValue({
      status: 200,
      body: {
        posts: [
          { ...POST, documentId: 'd1' },
          { ...POST, id: 'p2', title: 'Alt' },
        ],
      },
    });
    renderPage(<BlogPage {...props} />);
    expect(await screen.findByRole('link', { name: POST.title })).toHaveAttribute(
      'href',
      '/office/d1?bereich=blog'
    );
    expect(screen.getByRole('link', { name: 'Alt' })).toHaveAttribute(
      'href',
      '/sites/anna/blog/p2'
    );
  });

  const route = (postId: string) => (
    <ArticleRoute siteId="s1" handle="anna" postId={postId}>
      <p>Alter Editor</p>
    </ArticleRoute>
  );

  it('/sites/anna/blog/<id> leitet auf /office/<docId>?bereich=blog weiter', async () => {
    api.siteBlog.listSitePosts.mockResolvedValue({
      status: 200,
      body: { posts: [{ ...POST, documentId: 'd1' }] },
    });
    // The app's WebView keeps its query.
    renderPage(route('p1'), '/sites/anna/blog/p1?embedded=1');
    await waitFor(() => expect(location()).toBe('/office/d1?bereich=blog&embedded=1'));
    expect(screen.queryByText('Alter Editor')).toBeNull();
  });

  it('lässt einen Artikel ohne Dokument, wo er ist', async () => {
    renderPage(route('p1'), '/sites/anna/blog/p1');
    expect(await screen.findByText('Alter Editor')).toBeInTheDocument();
    expect(location()).toBe('/sites/anna/blog/p1');
  });

  it('zeigt bei einem Ladefehler den Fehler mit „Erneut versuchen“, nie den alten Editor', async () => {
    api.siteBlog.listSitePosts.mockResolvedValue({ status: 500, body: { error: 'x' } });
    renderPage(route('p1'), '/sites/anna/blog/p1');
    const retry = await screen.findByRole('button', { name: 'Erneut versuchen' });
    expect(screen.queryByText('Alter Editor')).toBeNull();
    api.siteBlog.listSitePosts.mockResolvedValue({
      status: 200,
      body: { posts: [{ ...POST, documentId: 'd1' }] },
    });
    await userEvent.click(retry);
    await waitFor(() => expect(location()).toBe('/office/d1?bereich=blog'));
  });

  it('wartet, solange eine gespeicherte Liste den Artikel noch nicht kennt', async () => {
    let answer: (value: unknown) => void = () => {};
    api.siteBlog.listSitePosts.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const client = new QueryClient();
    client.setQueryData(['sites', 'blog', 's1', 'list', {}], { posts: [] });
    renderPage(route('p1'), '/sites/anna/blog/p1', client);
    await waitFor(() => expect(api.siteBlog.listSitePosts).toHaveBeenCalled());
    expect(screen.queryByText('Alter Editor')).toBeNull();
    answer({ status: 200, body: { posts: [{ ...POST, documentId: 'd1' }] } });
    await waitFor(() => expect(location()).toBe('/office/d1?bereich=blog'));
  });

  it('sagt „nicht gefunden“, wenn auch die frische Liste den Artikel nicht hat', async () => {
    renderPage(route('weg'), '/sites/anna/blog/weg');
    expect(await screen.findByRole('heading', { name: 'Artikel nicht gefunden' })).toBeVisible();
    expect(screen.queryByText('Alter Editor')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Zu allen Artikeln' }));
    expect(location()).toBe('/sites/anna/blog');
  });

  it('behält den alten Editor, wenn er seinen Artikel selbst löscht', async () => {
    const client = new QueryClient();
    renderPage(route('p1'), '/sites/anna/blog/p1', client);
    await screen.findByText('Alter Editor');
    api.siteBlog.listSitePosts.mockResolvedValue({ status: 200, body: { posts: [] } });
    await client.invalidateQueries({ queryKey: ['sites', 'blog'] });
    expect(screen.getByText('Alter Editor')).toBeInTheDocument();
  });

  describe('mit der Frische der App (5 Minuten)', () => {
    const appClient = (posts?: object[]) => {
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false, staleTime: 5 * 60_000 } },
      });
      if (posts) client.setQueryData(['sites', 'blog', 's1', 'list', {}], { posts });
      return client;
    };
    const answer = (...posts: object[]) =>
      api.siteBlog.listSitePosts.mockResolvedValue({ status: 200, body: { posts } });
    const requests = () => api.siteBlog.listSitePosts.mock.calls.length;
    const notFound = () => screen.queryByRole('heading', { name: 'Artikel nicht gefunden' });
    const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
    beforeEach(() => api.siteBlog.listSitePosts.mockClear());

    it('findet einen Artikel, der nach dem Speichern der Liste entstand', async () => {
      answer({ ...POST, documentId: 'd1' });
      renderPage(route('p1'), '/sites/anna/blog/p1', appClient([]));
      await waitFor(() => expect(location()).toBe('/office/d1?bereich=blog'));
      expect(requests()).toBe(1);
    });

    it('fragt für eine unbekannte Kennung genau einmal nach, dann „nicht gefunden“', async () => {
      answer();
      renderPage(route('weg'), '/sites/anna/blog/weg', appClient([]));
      expect(notFound()).toBeNull();
      await waitFor(() => expect(notFound()).toBeInTheDocument());
      await settle();
      expect(requests()).toBe(1);
    });

    it('fragt nicht, wenn die gespeicherte Liste den Artikel kennt', async () => {
      renderPage(route('p1'), '/sites/anna/blog/p1', appClient([{ ...POST, documentId: null }]));
      expect(screen.getByText('Alter Editor')).toBeInTheDocument();
      await settle();
      expect(requests()).toBe(0);
    });

    it('fragt beim Wechsel zu einer anderen unbekannten Kennung neu', async () => {
      answer();
      function Switching() {
        const [postId, setPostId] = useState('weg');
        return (
          <>
            <button type="button" onClick={() => setPostId('p1')}>
              anderer
            </button>
            {route(postId)}
          </>
        );
      }
      renderPage(<Switching />, '/sites/anna/blog/weg', appClient([]));
      await waitFor(() => expect(notFound()).toBeInTheDocument());
      answer({ ...POST, documentId: 'd1' });
      await userEvent.click(screen.getByRole('button', { name: 'anderer' }));
      await waitFor(() => expect(location()).toBe('/office/d1?bereich=blog'));
      expect(requests()).toBe(2);
    });

    it('sagt offline nie „nicht gefunden“', async () => {
      onlineManager.setOnline(false);
      try {
        renderPage(route('p1'), '/sites/anna/blog/p1', appClient([]));
        expect(await screen.findByRole('button', { name: 'Erneut versuchen' })).toBeInTheDocument();
        expect(notFound()).toBeNull();
        answer({ ...POST, documentId: 'd1' });
      } finally {
        onlineManager.setOnline(true);
      }
      await waitFor(() => expect(location()).toBe('/office/d1?bereich=blog'));
    });
  });
});
