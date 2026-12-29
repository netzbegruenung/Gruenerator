import { type Site, type SitePost } from '@gruenerator/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { type ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

const api = vi.hoisted(() => ({
  siteBlog: { listSitePosts: vi.fn(), getSitePost: vi.fn(), listSiteTerms: vi.fn() },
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
  }),
}));
// The body editor is Tiptap; its own tests cover it, here it only has to stand in the layout.
vi.mock('./ArticleBodyEditor', () => ({ default: () => <div>Text des Artikels</div> }));

import { ArticleEditorPage } from './ArticleEditorPage';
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

function renderPage(page: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{page}</MemoryRouter>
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
