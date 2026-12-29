import {
  ARTICLE_TEXT_STORED,
  SITE_POST_CHANGED_CODE,
  SITE_POST_CHANGED_MESSAGE,
  type PublishSitePostBody,
  type SitePost,
  type SitePostOfDocument,
  type SiteRole,
} from '@gruenerator/contracts';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode } from 'react';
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
    getPostOfDocument: vi.fn(),
  },
}));

vi.mock('@gruenerator/shared/api', () => ({ getContractsClient: () => api }));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('@gruenerator/ui', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  toast,
}));
vi.mock('@gruenerator/shared/media-library', () => ({
  useMediaUpload: () => ({ upload: vi.fn(), isUploading: false, progress: 0 }),
}));
// The page inside the preview has its own tests; here only the dialog matters.
vi.mock('./ArticlePreview', () => ({ ArticlePreview: () => <p>So sieht der Artikel aus</p> }));

import { resetArticleDrafts } from './articleDrafts';
import { BlogPanel, DeleteDraftArticle } from './BlogPanel';
import {
  blogPanelRef,
  usePostOfDocument,
  useArticleTextRefresh,
  type FlushResult,
} from './usePostOfDocument';

const POST: SitePost = {
  id: 'p1',
  siteId: 's1',
  rev: 3,
  status: 'draft',
  slug: '',
  title: 'Ein Radweg für die Altstadt',
  excerpt: 'Warum wir den Ring sicher machen.',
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
  sitePublished: true,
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
const flushDocument = vi.fn(async (): Promise<FlushResult> => 'ok');
const onJump = vi.fn();

function Refresh() {
  useArticleTextRefresh(provider, 'd1');
  return null;
}

function renderPanel(props: Partial<Parameters<typeof BlogPanel>[0]> & { role?: SiteRole } = {}) {
  const { role = 'admin', ...rest } = props;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const user = userEvent.setup();
  const tree = (open: boolean) => (
    <QueryClientProvider client={client}>
      <Refresh />
      {open && (
        <BlogPanel postRef={ref(role)} flushDocument={flushDocument} onJump={onJump} {...rest} />
      )}
    </QueryClientProvider>
  );
  const result = render(tree(true));
  /** The sidebar closing or opening, without a blur. */
  const setOpen = (open: boolean) => result.rerender(tree(open));
  return { ...result, user, client, setOpen };
}

beforeEach(() => {
  vi.clearAllMocks();
  resetArticleDrafts();
  flushDocument.mockResolvedValue('ok');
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

type Write = (args: unknown) => Promise<unknown>;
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

  it('reads the article again when the window is back, as somebody else may have published', async () => {
    server = { ...server, status: 'published', hasUnpublishedChanges: true };
    renderPanel({ role: 'editor' });
    await screen.findByText('Online · Änderungen noch nicht veröffentlicht');

    server = { ...server, hasUnpublishedChanges: false };
    act(() => focusManager.setFocused(false));
    act(() => focusManager.setFocused(true));
    expect(await screen.findByText('Online')).toBeInTheDocument();
    focusManager.setFocused(undefined);
  });

  it.each([
    ['offline', 'Du bist gerade offline. Deine letzten Änderungen sind noch nicht angekommen.'],
    ['rename-failed', /neue Titel konnte nicht gespeichert/],
  ] as const)('does not publish when the flush says %s', async (result, message) => {
    flushDocument.mockResolvedValue(result);
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Veröffentlichen' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(api.siteBlog.publishSitePost).not.toHaveBeenCalled();
  });

  it.each(['editor', 'viewer'] as const)(
    '%s: no publishing, fields only to write',
    async (role) => {
      renderPanel({ role });
      expect(await screen.findByRole('button', { name: 'Vorschau' })).toBeInTheDocument();
      if (role === 'editor') {
        expect(await screen.findByLabelText('Kurzfassung')).toBeInTheDocument();
        expect(screen.getByLabelText('Kategorien')).toBeInTheDocument();
      } else {
        expect(await screen.findByText('Warum wir den Ring sicher machen.')).toBeInTheDocument();
        expect(screen.queryByRole('textbox')).toBeNull();
      }
      expect(screen.queryByText('Veröffentlichen können Admins der Website.') !== null).toBe(
        role === 'editor'
      );
      expect(button('Veröffentlichen')).toBeNull();
      expect(button('Artikel löschen')).toBeNull();
    }
  );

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

  it('offers no jump to the title where there is none to jump to', async () => {
    problems = [{ field: 'title', message: 'Der Titel fehlt' }];
    renderPanel({ canJumpToTitle: false });
    await screen.findByText('Der Titel fehlt');
    expect(button('Zum Feld: Titel')).toBeNull();
  });

  it.each([
    ['with the editor role', () => ({ role: 'editor' as const, ownsDocument: true })],
    [
      'with a role but without Websites',
      () => ({
        postRef: blogPanelRef(
          { post: ref('editor'), ownedArticle: null },
          { canSeeSites: false, ownsDocument: true }
        )!,
      }),
    ],
  ])('the owner of a draft %s can delete it', async (_name, props) => {
    const { user } = renderPanel(props());
    await user.click(await screen.findByRole('button', { name: 'Artikel löschen' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Artikel löschen',
      })
    );
    await waitFor(() => expect(api.siteBlog.deleteSitePost).toHaveBeenCalled());
  });

  it('the owner without a role on the Website sees only what deleting takes', async () => {
    const owned = {
      siteId: 's1',
      postId: 'p1',
      siteTitle: 'Anna Grün',
      siteTrashed: false,
      status: 'draft' as const,
    };
    const { user, container } = renderPanel({ postRef: owned, ownsDocument: true });
    expect(screen.getByText(/ein Artikel auf „Anna Grün“/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(api.siteBlog.getSitePost).not.toHaveBeenCalled();
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Artikel löschen' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  });

  it('offers the owner deleting on a Website in the Papierkorb, also what was published', () => {
    const owned = {
      siteId: 's1',
      postId: 'p1',
      siteTitle: 'Anna Grün',
      status: 'published' as const,
    };
    renderPanel({ postRef: { ...owned, siteTrashed: true }, ownsDocument: true });
    expect(screen.getByText(/Diese Website liegt im Papierkorb/)).toBeInTheDocument();
    expect(screen.queryByText(/keine Rechte mehr/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Artikel löschen' })).toBeInTheDocument();
  });

  it('saves an emptied address of a draft, so that it comes from the title again', async () => {
    server = { ...server, slug: 'radweg' };
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: /Mehr/ }));
    await user.clear(screen.getByLabelText('Adresse'));
    await user.tab();
    await waitFor(() => expect(server.slug).toBe(''));
    expect(screen.getByText('…/blog/(aus dem Titel)')).toBeInTheDocument();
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

describe('BlogPanel: publishing and saving in order', () => {
  it('shows that it waits, and gives up after ten seconds', async () => {
    let arrive: (result: FlushResult) => void = () => {};
    flushDocument.mockImplementation(() => new Promise((resolve) => (arrive = resolve)));
    renderPanel();
    const publish = await screen.findByRole('button', { name: 'Veröffentlichen' });
    vi.useFakeTimers();
    try {
      await act(async () => publish.click());
      expect(screen.getByText('Deine letzten Änderungen werden übertragen …')).toBeInTheDocument();
      await act(async () => vi.advanceTimersByTimeAsync(10_000));
      expect(
        screen.getByText(
          'Deine letzten Änderungen sind noch nicht angekommen. Versuch es gleich noch einmal.'
        )
      ).toBeInTheDocument();
      await act(async () => arrive('ok'));
      expect(api.siteBlog.publishSitePost).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a viewer previews without sending anything', async () => {
    flushDocument.mockResolvedValue('offline');
    const { user } = renderPanel({ role: 'viewer' });
    await user.click(await screen.findByRole('button', { name: 'Vorschau' }));
    expect(await screen.findByText('So sieht der Artikel aus')).toBeInTheDocument();
    expect(flushDocument).not.toHaveBeenCalled();
  });

  it('opens no preview when the fresh text cannot be read', async () => {
    const { user } = renderPanel();
    await screen.findByRole('region', { name: 'Hinweise' });
    api.siteBlog.previewSitePost.mockResolvedValue({ status: 503, body: { error: 'x' } });
    await user.click(screen.getByRole('button', { name: 'Vorschau' }));
    expect((await screen.findAllByText(/Text ist gerade nicht erreichbar/)).length).toBeGreaterThan(
      0
    );
    expect(screen.queryByText('So sieht der Artikel aus')).toBeNull();
  });

  it('names the unsaved field behind „Mehr“, opens it and focuses it', async () => {
    const { user } = renderPanel();
    const more = await screen.findByRole('button', { name: /Mehr/ });
    await user.click(more);
    await user.type(screen.getByLabelText('Adresse'), 'a--');
    await user.click(more);
    await user.click(screen.getByRole('button', { name: 'Veröffentlichen' }));

    expect(await screen.findByText(/Bitte prüf das Feld „Adresse“/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Adresse')).toHaveFocus());
    expect(api.siteBlog.publishSitePost).not.toHaveBeenCalled();
  });

  it('„Offline nehmen“ waits for the field save and takes its rev', async () => {
    server = { ...server, status: 'published' };
    const { user } = renderPanel();
    let answer: () => void = () => {};
    const gate = new Promise<void>((resolve) => (answer = resolve));
    const save = api.siteBlog.updateSitePost.getMockImplementation() as Write;
    api.siteBlog.updateSitePost.mockImplementation(async (args) => {
      await gate;
      return save(args);
    });
    await user.type(await screen.findByLabelText('Kurzfassung'), ' Neu');
    await user.click(screen.getByRole('button', { name: 'Offline nehmen' }));
    expect(api.siteBlog.publishSitePost).not.toHaveBeenCalled();
    answer();
    expect(await screen.findByText('Entwurf')).toBeInTheDocument();
    expect(api.siteBlog.publishSitePost).toHaveBeenCalledWith({
      params: { id: 's1', postId: 'p1' },
      body: { action: 'unpublish', rev: 4 },
    });
  });

  it('a field left while publishing runs is saved after it', async () => {
    const { user } = renderPanel();
    let answer: () => void = () => {};
    const gate = new Promise<void>((resolve) => (answer = resolve));
    const publish = api.siteBlog.publishSitePost.getMockImplementation() as Write;
    api.siteBlog.publishSitePost.mockImplementation(async (args) => {
      await gate;
      return publish(args);
    });
    await user.click(await screen.findByRole('button', { name: 'Veröffentlichen' }));
    await waitFor(() => expect(api.siteBlog.publishSitePost).toHaveBeenCalled());
    await user.type(screen.getByLabelText('Kurzfassung'), ' Neu');
    await user.tab();
    expect(api.siteBlog.updateSitePost).not.toHaveBeenCalled();
    answer();
    await waitFor(() => expect(server.excerpt).toBe(`${POST.excerpt} Neu`));
    expect(screen.queryByText(SITE_POST_CHANGED_MESSAGE)).toBeNull();
  });

  it('keeps a failed save while closed, says so, and shows it again', async () => {
    api.siteBlog.updateSitePost.mockRejectedValue(new Error('Network Error'));
    const { user, setOpen } = renderPanel();
    await user.type(await screen.findByLabelText('Kurzfassung'), ' Neu');
    setOpen(false);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        '„Kurzfassung“ wurde nicht gespeichert. Öffne den Bereich „Blog“, um es noch einmal zu versuchen.'
      )
    );
    setOpen(true);
    expect(await screen.findByLabelText('Kurzfassung')).toHaveValue(`${POST.excerpt} Neu`);
    expect(screen.getByText('Speichern ging nicht. Versuch es noch einmal.')).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledTimes(1);
  });
});

/** Deleting while the server closes the room: the panel goes before the answer is there. */
describe('BlogPanel: „Artikel löschen“ outlives the panel', () => {
  let answer: () => void = () => {};
  let deleted = false;

  beforeEach(() => {
    deleted = false;
    const gate = new Promise<void>((resolve) => (answer = resolve));
    api.siteBlog.deleteSitePost.mockImplementation(async () => {
      await gate;
      deleted = true;
      return { status: 204, body: undefined };
    });
    api.siteBlog.getPostOfDocument.mockImplementation(async () => ({
      status: 200,
      body: { post: deleted ? null : ref('admin'), ownedArticle: null },
    }));
  });

  /** What the docs editor knows about the document, above whatever it shows. */
  function Editor({ children }: { children: ReactNode }) {
    const { data } = usePostOfDocument('d1');
    return (
      <>
        <output>{data?.post ? 'Artikel' : 'kein Artikel'}</output>
        {children}
      </>
    );
  }

  const confirm = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: 'Artikel löschen' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Artikel löschen',
      })
    );
    await waitFor(() => expect(api.siteBlog.deleteSitePost).toHaveBeenCalled());
  };

  const renderIn = (content: (open: boolean) => ReactNode) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const tree = (open: boolean) => (
      <QueryClientProvider client={client}>
        <Editor>{content(open)}</Editor>
      </QueryClientProvider>
    );
    const result = render(tree(true));
    return { user: userEvent.setup(), close: () => result.rerender(tree(false)) };
  };

  it('the article of the document is asked for again, and the person is told', async () => {
    const { user, close } = renderIn(
      (open) => open && <BlogPanel postRef={ref('admin')} flushDocument={flushDocument} />
    );
    expect(await screen.findByText('Artikel')).toBeInTheDocument();
    await confirm(user);
    close();
    answer();
    expect(await screen.findByText('kein Artikel')).toBeInTheDocument();
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('Artikel im Papierkorb', expect.anything())
    );
  });

  it('the dialog of a refused delete still closes', async () => {
    const onDeleted = vi.fn();
    const { user, close } = renderIn(
      (open) => open && <DeleteDraftArticle postRef={ref('admin')} onDeleted={onDeleted} />
    );
    await confirm(user);
    close();
    answer();
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(screen.getByRole('status')).toHaveTextContent('kein Artikel');
  });
});

describe('BlogPanel: what it says', () => {
  it.each([
    ['published', false, true],
    ['published', true, false],
    ['draft', false, false],
  ] as const)('%s, Website online %s: says it is not seen yet %s', async (status, online, said) => {
    server = { ...server, status };
    renderPanel({ postRef: { ...ref('admin'), sitePublished: online } });
    await screen.findByRole('button', { name: 'Vorschau' });
    const hidden = 'Veröffentlichte Artikel sind erst zu sehen, wenn die Website online ist.';
    await waitFor(() => expect(screen.queryByText(hidden) !== null).toBe(said));
  });

  it('keeps the waiting message rendered while it is empty', async () => {
    renderPanel();
    await screen.findByRole('button', { name: 'Vorschau' });
    const waiting = screen.getAllByRole('status').find((node) => node.textContent === '')!;
    expect(waiting).toBeDefined();
    expect(waiting.className).not.toMatch(/hidden/);
  });

  it('saves a field that was not left when the panel closes', async () => {
    const { user, setOpen } = renderPanel();
    await user.type(await screen.findByLabelText('Kurzfassung'), ' Neu');
    setOpen(false);
    await waitFor(() => expect(server.excerpt).toBe(`${POST.excerpt} Neu`));
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('blogPanelRef', () => {
  it('shows the article, to the owner what deleting takes, and nothing without access', () => {
    const post = ref('editor');
    const owned = {
      siteId: 's1',
      postId: 'p1',
      siteTitle: 'Anna Grün',
      siteTrashed: false,
      status: 'draft' as const,
    };
    const access = { canSeeSites: true, ownsDocument: false };
    const hidden = { ...access, canSeeSites: false };
    expect(blogPanelRef(undefined, access)).toBeNull();
    expect(blogPanelRef({ post: null, ownedArticle: null }, access)).toBeNull();
    expect(blogPanelRef({ post, ownedArticle: null }, hidden)).toBeNull();
    expect(blogPanelRef({ post, ownedArticle: null }, access)).toBe(post);
    expect(blogPanelRef({ post: null, ownedArticle: owned }, hidden)).toBe(owned);
  });
});
