import {
  ARTICLE_TEXT_STORED,
  SITE_POST_CHANGED_CODE,
  SITE_POST_CHANGED_MESSAGE,
  type PublishSitePostBody,
  type SitePost,
  type SitePostOfDocument,
  type SiteRole,
} from '@gruenerator/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

const api = vi.hoisted(() => ({
  siteBlog: {
    getSitePost: vi.fn(),
    previewSitePost: vi.fn(),
    listSiteTerms: vi.fn(),
    updateSitePost: vi.fn(),
    publishSitePost: vi.fn(),
    deleteSitePost: vi.fn(),
  },
}));

vi.mock('@gruenerator/shared/api', () => ({ getContractsClient: () => api }));
vi.mock('@gruenerator/shared/media-library', () => ({
  useMediaUpload: () => ({ upload: vi.fn(), isUploading: false, progress: 0 }),
}));
// The page inside the preview has its own tests; here only the dialog matters.
vi.mock('./ArticlePreview', () => ({ ArticlePreview: () => <p>So sieht der Artikel aus</p> }));

import { BlogPanel } from './BlogPanel';
import { blogPanelRef, useArticleTextRefresh } from './usePostOfDocument';

const POST: SitePost = {
  id: 'p1',
  siteId: 's1',
  rev: 3,
  status: 'draft',
  slug: '',
  title: 'Ein Radweg für die Altstadt',
  excerpt: 'Warum wir den Ring sicher machen.',
  body: {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Text' }] }],
  },
  documentId: 'd1',
  coverImage: '',
  coverImageFocus: null,
  authorName: '',
  metaDescription: '',
  categories: [],
  tags: [],
  publishedAt: null,
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  hasUnpublishedChanges: false,
};

const ref = (role: SiteRole): SitePostOfDocument => ({
  siteId: 's1',
  postId: 'p1',
  siteTitle: 'Anna Grün',
  subdomain: 'anna',
  role,
});

let server: SitePost;
let problems: { field: string; message: string }[];
const listeners = new Set<(data: { payload: string }) => void>();
const provider = {
  on: (_event: 'stateless', listener: (data: { payload: string }) => void) =>
    listeners.add(listener),
  off: (_event: 'stateless', listener: (data: { payload: string }) => void) =>
    listeners.delete(listener),
};
const flushDocument = vi.fn(async () => true);
const onJump = vi.fn();

function Refresh() {
  useArticleTextRefresh(provider);
  return null;
}

function renderPanel(props: Partial<Parameters<typeof BlogPanel>[0]> & { role?: SiteRole } = {}) {
  const { role = 'admin', ...rest } = props;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const user = userEvent.setup();
  const result = render(
    <QueryClientProvider client={client}>
      <Refresh />
      <BlogPanel
        documentId="d1"
        postRef={ref(role)}
        flushDocument={flushDocument}
        onJump={onJump}
        {...rest}
      />
    </QueryClientProvider>
  );
  return { ...result, user, client };
}

beforeEach(() => {
  vi.clearAllMocks();
  flushDocument.mockResolvedValue(true);
  listeners.clear();
  server = { ...POST };
  problems = [];
  api.siteBlog.getSitePost.mockImplementation(async () => ({
    status: 200,
    body: { post: server },
  }));
  api.siteBlog.previewSitePost.mockImplementation(async () => ({
    status: 200,
    body: { post: server, problems, notices: ['media'] },
  }));
  api.siteBlog.listSiteTerms.mockResolvedValue({ status: 200, body: { terms: [] } });
  api.siteBlog.publishSitePost.mockImplementation(
    async ({ body }: { body: PublishSitePostBody }) => {
      server = {
        ...server,
        rev: server.rev + 1,
        status: body.action === 'publish' ? 'published' : 'draft',
        hasUnpublishedChanges: false,
      };
      return { status: 200, body: { post: server } };
    }
  );
  api.siteBlog.updateSitePost.mockImplementation(async ({ body }: { body: { rev: number } }) => {
    if (body.rev !== server.rev) {
      return {
        status: 409,
        body: { error: SITE_POST_CHANGED_MESSAGE, code: SITE_POST_CHANGED_CODE },
      };
    }
    server = { ...server, ...body, rev: server.rev + 1 };
    return { status: 200, body: { post: server } };
  });
  api.siteBlog.deleteSitePost.mockResolvedValue({ status: 204, body: undefined });
});

const button = (name: string) => screen.queryByRole('button', { name });

describe('BlogPanel', () => {
  it('admin: draft, publish, online; after a text change „Aktualisieren“ and „Offline nehmen“', async () => {
    const { user } = renderPanel();
    expect(await screen.findByText('Entwurf')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));

    expect(await screen.findByText('Online')).toBeInTheDocument();
    expect(flushDocument).toHaveBeenCalled();
    expect(api.siteBlog.publishSitePost).toHaveBeenCalledWith({
      params: { id: 's1', postId: 'p1' },
      body: { action: 'publish', rev: 3 },
    });
    expect(button('Aktualisieren')).toBeNull();

    server = { ...server, hasUnpublishedChanges: true };
    act(() => listeners.forEach((listener) => listener({ payload: ARTICLE_TEXT_STORED })));
    expect(
      await screen.findByText('Online · Änderungen noch nicht veröffentlicht')
    ).toBeInTheDocument();
    expect(button('Aktualisieren')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Offline nehmen' }));
    expect(await screen.findByText('Entwurf')).toBeInTheDocument();
  });

  it('does not publish while the own changes have not arrived', async () => {
    flushDocument.mockResolvedValue(false);
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Veröffentlichen' }));
    expect(
      await screen.findByText(
        'Du bist gerade offline. Deine letzten Änderungen sind noch nicht angekommen.'
      )
    ).toBeInTheDocument();
    expect(api.siteBlog.publishSitePost).not.toHaveBeenCalled();
  });

  it('editor: fields yes, publishing no', async () => {
    renderPanel({ role: 'editor' });
    expect(await screen.findByLabelText('Kurzfassung')).toBeInTheDocument();
    expect(screen.getByLabelText('Kategorien')).toBeInTheDocument();
    expect(button('Veröffentlichen')).toBeNull();
    expect(button('Artikel löschen')).toBeNull();
  });

  it('viewer: no fields to write into', async () => {
    renderPanel({ role: 'viewer' });
    expect(await screen.findByText('Warum wir den Ring sicher machen.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(button('Veröffentlichen')).toBeNull();
    expect(button('Vorschau')).not.toBeNull();
  });

  it('saves a field when it is left', async () => {
    const { user } = renderPanel();
    const excerpt = await screen.findByLabelText('Kurzfassung');
    await user.clear(excerpt);
    await user.type(excerpt, 'Neu');
    await user.tab();
    await waitFor(() =>
      expect(api.siteBlog.updateSitePost).toHaveBeenCalledWith({
        params: { id: 's1', postId: 'p1' },
        body: { rev: 3, excerpt: 'Neu' },
      })
    );
  });

  it('saves again after a write that never reached the server', async () => {
    api.siteBlog.updateSitePost.mockRejectedValueOnce(new Error('Network Error'));
    const { user } = renderPanel();
    const excerpt = await screen.findByLabelText('Kurzfassung');
    await user.clear(excerpt);
    await user.type(excerpt, 'Neu');
    await user.tab();
    expect(
      await screen.findByText('Speichern ging nicht. Versuch es noch einmal.')
    ).toBeInTheDocument();
    await user.click(excerpt);
    await user.tab();
    await waitFor(() => expect(server.excerpt).toBe('Neu'));
  });

  it('keeps the own input and says so when somebody else saved meanwhile', async () => {
    const { user } = renderPanel();
    const excerpt = await screen.findByLabelText('Kurzfassung');
    await user.clear(excerpt);
    await user.type(excerpt, 'Meine Fassung');
    server = { ...server, rev: 4, excerpt: 'Fremde Fassung' };
    await user.tab();

    expect(await screen.findByText(SITE_POST_CHANGED_MESSAGE)).toBeInTheDocument();
    expect(excerpt).toHaveValue('Meine Fassung');
    expect(excerpt).toHaveAttribute('aria-invalid', 'true');
    expect(excerpt).toHaveAccessibleDescription(SITE_POST_CHANGED_MESSAGE);
    expect(await screen.findByText('Gespeichert ist: Fremde Fassung')).toBeInTheDocument();
    expect(server.excerpt).toBe('Fremde Fassung');

    // Leaving the field again overwrites nothing.
    await user.click(excerpt);
    await user.tab();
    expect(server.excerpt).toBe('Fremde Fassung');

    await user.click(screen.getByRole('button', { name: 'Meine Eingabe speichern' }));
    await waitFor(() => expect(server.excerpt).toBe('Meine Fassung'));
  });

  it('lists what blocks publishing with a jump, and the hints apart from it', async () => {
    problems = [
      { field: 'title', message: 'Der Titel fehlt' },
      { field: 'slug', message: 'Diese Adresse ist für das Blog reserviert' },
    ];
    const { user } = renderPanel();
    const blockers = await screen.findByRole('region', {
      name: 'Das verhindert das Veröffentlichen',
    });
    const hints = screen.getByRole('region', { name: 'Hinweise' });
    expect(within(blockers).getByText('Der Titel fehlt')).toBeInTheDocument();
    expect(within(hints).getByText('Videos, Audio und Dateien entfallen.')).toBeInTheDocument();
    expect(within(hints).getByText('Titelbild fehlt.')).toBeInTheDocument();
    expect(within(hints).queryByText('Der Titel fehlt')).toBeNull();

    await user.click(within(blockers).getByRole('button', { name: 'Zum Feld: Titel' }));
    expect(onJump).toHaveBeenCalledWith('title');
    await user.click(within(blockers).getByRole('button', { name: 'Zum Feld: Adresse' }));
    await waitFor(() => expect(screen.getByLabelText('Adresse')).toHaveFocus());
  });

  it('drops the refusal of a publish once the article was read again', async () => {
    api.siteBlog.publishSitePost.mockResolvedValueOnce({
      status: 422,
      body: { error: 'x', issues: [{ field: 'slug', message: 'Diese Adresse ist vergeben' }] },
    });
    const { user } = renderPanel();
    await screen.findByRole('region', { name: 'Hinweise' });
    await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));
    expect(await screen.findByText('Diese Adresse ist vergeben')).toBeInTheDocument();

    act(() => listeners.forEach((listener) => listener({ payload: ARTICLE_TEXT_STORED })));
    await waitFor(() => expect(screen.queryByText('Diese Adresse ist vergeben')).toBeNull());
  });

  it('the owner of a draft can delete it', async () => {
    const { user } = renderPanel({ role: 'editor', ownsDocument: true });
    await user.click(await screen.findByRole('button', { name: 'Artikel löschen' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Artikel löschen',
      })
    );
    await waitFor(() => expect(api.siteBlog.deleteSitePost).toHaveBeenCalled());
  });

  it('the owner without a role on the Website sees only what deleting takes', async () => {
    const owned = { siteId: 's1', postId: 'p1', siteTitle: 'Anna Grün', status: 'draft' as const };
    const { user, container } = renderPanel({ postRef: owned, ownsDocument: true });
    expect(screen.getByText(/ein Artikel auf „Anna Grün“/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(api.siteBlog.getSitePost).not.toHaveBeenCalled();
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Artikel löschen' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  });

  it.each(['admin', 'viewer'] as const)('has no axe findings for %s', async (role) => {
    problems = [{ field: 'title', message: 'Der Titel fehlt' }];
    const { container } = renderPanel({ role });
    await screen.findByRole('button', { name: 'Vorschau' });
    expect(await axe(container)).toHaveNoViolations();
  });

  it('gives focus back to the button after the preview', async () => {
    const { user } = renderPanel();
    const open = await screen.findByRole('button', { name: 'Vorschau' });
    await user.click(open);
    expect(await screen.findByText('So sieht der Artikel aus')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Schließen' }));
    await waitFor(() => expect(open).toHaveFocus());
  });
});

describe('blogPanelRef', () => {
  const post = ref('editor');
  const owned = { siteId: 's1', postId: 'p1', siteTitle: 'Anna Grün', status: 'draft' as const };
  const access = { canSeeSites: true };

  it('shows nothing without an article or without access to Websites', () => {
    expect(blogPanelRef(undefined, access)).toBeNull();
    expect(blogPanelRef({ post: null, ownedArticle: null }, access)).toBeNull();
    expect(blogPanelRef({ post, ownedArticle: null }, { canSeeSites: false })).toBeNull();
  });

  it('shows the article, and to the owner what deleting takes', () => {
    expect(blogPanelRef({ post, ownedArticle: null }, access)).toBe(post);
    expect(blogPanelRef({ post: null, ownedArticle: owned }, { canSeeSites: false })).toBe(owned);
  });
});
