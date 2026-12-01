import { type PdfComment } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { server } from '../../test/msw-server';
import { act, axe, renderWithProviders, screen, waitFor } from '../../test-utils';

import { CommentLayer } from './CommentLayer';
import { CommentsPanel } from './CommentsPanel';
import { usePdfCommentsStore } from './pdfCommentsStore';
import { usePdfRemoteStore } from './pdfRemoteStore';
import { usePdfUiStore } from './pdfUiStore';
import { baseEdits, PAGE_ID } from './testFixtures';
import { useCommentsSync } from './useComments';

const DOC = '22222222-2222-4222-8222-222222222222';
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const comment = (n: number, over: Partial<PdfComment> = {}): PdfComment => ({
  id: uid(n),
  parentId: null,
  pageId: PAGE_ID,
  x: 20,
  y: 30,
  authorId: uid(900),
  authorName: 'Anna',
  body: `Text ${n}`,
  resolved: false,
  createdAt: '2026-12-01T10:00:00.000Z',
  ...over,
});

let store: PdfComment[] = [];
let listCalls = 0;
const patches: unknown[] = [];

function serve() {
  server.use(
    http.get('*/api/pdf-documents/:id/comments', () => {
      listCalls += 1;
      return HttpResponse.json({ comments: store });
    }),
    http.post('*/api/pdf-documents/:id/comments', async ({ request }) => {
      const body = (await request.json()) as Partial<PdfComment>;
      const created = comment(store.length + 1, { ...body, authorName: 'Ich' });
      store = [...store, created];
      return HttpResponse.json(created, { status: 201 });
    }),
    http.patch('*/api/pdf-documents/:id/comments/:commentId', async ({ request, params }) => {
      const body = (await request.json()) as { resolved: boolean };
      patches.push(body);
      store = store.map((c) => (c.id === params['commentId'] ? { ...c, ...body } : c));
      return HttpResponse.json(store.find((c) => c.id === params['commentId']));
    })
  );
}

function Panel({ readOnly = false }: { readOnly?: boolean }) {
  useCommentsSync(DOC);
  return (
    <CommentsPanel documentId={DOC} ydoc={null as never} edits={baseEdits} readOnly={readOnly} />
  );
}

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});
beforeEach(() => {
  store = [];
  listCalls = 0;
  patches.length = 0;
  usePdfCommentsStore.getState().reset();
  usePdfUiStore.getState().reset();
  usePdfRemoteStore.getState().setRemote([]);
  serve();
});

describe('CommentsPanel', () => {
  it('explains how to place a comment when there is none', async () => {
    renderWithProviders(<Panel />);
    expect(
      await screen.findByText(
        'Neue Kommentare setzt du mit dem Werkzeug „Kommentar“ direkt auf die Seite.'
      )
    ).toBeInTheDocument();
  });

  it('shows a new comment placed with a pin', async () => {
    const { user } = renderWithProviders(<Panel />);
    await screen.findByText(/Neue Kommentare setzt du/);
    act(() => usePdfCommentsStore.getState().startPin({ pageId: PAGE_ID, x: 5, y: 6 }));
    await user.type(await screen.findByLabelText(/Neuer Kommentar auf Seite 1/), 'Bitte prüfen');
    await user.click(screen.getByRole('button', { name: 'Kommentieren' }));
    expect(await screen.findByText('Bitte prüfen')).toBeInTheDocument();
    expect(screen.getByText('Ich')).toBeInTheDocument();
    expect(usePdfCommentsStore.getState().localVersion).toBe(1);
  });

  it('resolves a thread with PATCH {resolved:true} and folds it away', async () => {
    store = [comment(1)];
    const { user } = renderWithProviders(<Panel />);
    await user.click(await screen.findByRole('button', { name: 'Erledigt' }));
    await waitFor(() => expect(patches).toEqual([{ resolved: true }]));
    expect(await screen.findByText('Erledigt · 1')).toBeInTheDocument();
  });

  it('shows "Unbekannt" without an author name', async () => {
    store = [comment(1, { authorName: null, authorId: null })];
    renderWithProviders(<Panel />);
    expect(await screen.findByText('Unbekannt')).toBeInTheDocument();
  });

  it('shows comments to a reader without any input', async () => {
    store = [comment(1)];
    renderWithProviders(<Panel readOnly />);
    expect(await screen.findByText('Text 1')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Erledigt' })).toBeNull();
  });

  it('refetches when a remote commentsVersion goes up', async () => {
    renderWithProviders(<Panel />);
    await waitFor(() => expect(listCalls).toBe(1));
    const remote = (v: number) => [
      { clientId: 7, name: 'Bo', color: '#000', selection: [], fieldId: null, commentsVersion: v },
    ];
    act(() => usePdfRemoteStore.getState().setRemote(remote(0)));
    act(() => usePdfRemoteStore.getState().setRemote(remote(1)));
    await waitFor(() => expect(listCalls).toBe(2));
  });

  it('puts a pin at the page centre with Enter and shows existing pins', async () => {
    store = [comment(1)];
    usePdfUiStore.getState().setTool('comment');
    const page = {
      pageId: PAGE_ID,
      index: 0,
      width: 595,
      height: 842,
      rotation: 0 as const,
      scale: 1,
    };
    const { user } = renderWithProviders(
      <Routes>
        <Route
          path="/pdf/:id"
          element={
            <CommentLayer
              page={page}
              ctx={{ ydoc: null as never, edits: baseEdits, readOnly: false }}
            />
          }
        />
      </Routes>,
      { route: `/pdf/${DOC}` }
    );
    expect(
      await screen.findByRole('button', { name: /Kommentar 1 auf Seite 1 von Anna/ })
    ).toBeInTheDocument();
    (await screen.findByTestId('pdfe-tool-comment')).focus();
    await user.keyboard('{Enter}');
    expect(usePdfCommentsStore.getState().pending).toEqual({ pageId: PAGE_ID, x: 297.5, y: 421 });
  });

  it('has no axe violations', async () => {
    store = [comment(1), comment(2, { resolved: true })];
    const { container } = renderWithProviders(<Panel />);
    await screen.findByText('Text 1');
    expect(await axe(container)).toHaveNoViolations();
  });
});
