import { type BoardComment } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders } from '../../../test-utils';

import {
  CanvasCommentsPanel,
  CanvasCommentsProvider,
  CanvasCommentsToggle,
  renderCanvasComments,
} from './CanvasComments';

import type { PageOverlayApi } from '@ggraphic/editor/shell';

vi.mock('../../boards/components/UserMentionPopover', () => ({ UserMentionPopover: () => null }));

// Registers stickers and logos, which nothing here draws.
vi.mock('../canvasHost', () => ({}));
const docPages = vi.hoisted(() => ({ ids: ['p1', 'p2'] }));
vi.mock('@ggraphic/editor/collab', () => ({ readPages: () => docPages.ids.map((id) => ({ id })) }));
vi.mock('@ggraphic/editor/shell', () => ({
  EDITOR_KEY_SHIELD_ATTRIBUTE: 'data-canvas-key-shield',
}));
vi.mock('../../boards/hooks/useBoardCommentSignal', () => ({ useBoardCommentSignal: () => {} }));

const CANVAS = 'c1';
const API = `http://localhost/api/board-comments/${CANVAS}`;

const comment = (cardId: string, text: string): BoardComment => ({
  id: `comment-${cardId}`,
  board_id: CANVAS,
  card_id: cardId,
  parent_id: null,
  user_id: 'u2',
  content: null,
  blocks: [{ type: 'text', text }],
  mentioned_user_ids: [],
  is_edited: false,
  edited_at: null,
  created_at: '2026-12-20T10:00:00Z',
  updated_at: '2026-12-20T10:00:00Z',
  author_name: 'Aileen Lorenz',
  author_avatar_robot_id: 1,
  reactions: [],
  reactionSummaries: [],
  replies: [],
  reply_count: 0,
});

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
  Element.prototype.scrollIntoView = () => {};
});

const rect = { x: 10, y: 20, width: 100, height: 40 };
/** A duplicated page: same element ids on both. */
const page = (pageId: string, pageNumber: number): PageOverlayApi => ({
  pageId,
  pageNumber,
  elements: [
    { id: 'title', label: 'Text: Klimaschutz', rect, layer: 1 },
    {
      id: 'background',
      label: 'Hintergrund',
      rect: { x: 0, y: 0, width: 400, height: 500 },
      layer: 0,
    },
  ],
});
const PAGES = [page('p1', 1), page('p2', 2)];

const posted: string[] = [];
function stubServer(counts: Record<string, number>) {
  posted.length = 0;
  server.use(
    http.get(`${API}/comment-counts`, () => HttpResponse.json({ counts })),
    http.get(`${API}/cards/:cardId/comments`, ({ params }) =>
      HttpResponse.json([comment(String(params.cardId), `Zu ${String(params.cardId)}`)])
    ),
    http.post(`${API}/cards/:cardId/comments`, ({ params }) => {
      posted.push(String(params.cardId));
      return HttpResponse.json(comment(String(params.cardId), 'neu'), { status: 201 });
    })
  );
}

function Search() {
  return <output data-testid="search">{useLocation().search}</output>;
}

const user = { id: 'me', name: 'Test', avatarRobotId: 1 };
const render = (search = '', pages = PAGES) =>
  renderWithProviders(
    <Routes>
      <Route
        path="/studio/canvas/:id"
        element={
          <CanvasCommentsProvider canvasId={CANVAS} ydoc={{} as never} user={user}>
            <CanvasCommentsToggle />
            {pages.map((p) => (
              <div key={p.pageId}>{renderCanvasComments(p)}</div>
            ))}
            <CanvasCommentsPanel />
            <Search />
          </CanvasCommentsProvider>
        }
      />
    </Routes>,
    { route: `/studio/canvas/${CANVAS}${search}` }
  );

describe('CanvasComments', () => {
  it('pins the comments of a duplicated page to that page only', async () => {
    stubServer({ 'p2:title': 2 });
    render();
    const pins = await screen.findAllByRole('button', {
      name: '2 Kommentare zu Text: Klimaschutz',
    });
    expect(pins).toHaveLength(1);
    await userEvent.click(pins[0]!);
    const dialog = screen.getByRole('dialog', {
      name: 'Kommentare zu Seite 2: Text: Klimaschutz',
    });
    expect(await within(dialog).findByText('Zu p2:title')).toBeInTheDocument();
    expect(dialog).toHaveFocus();
  });

  it('offers every element while picking and stores the comment on it', async () => {
    stubServer({});
    const { container } = render();
    const toggle = await screen.findByRole('button', { name: 'Kommentare' });
    expect(screen.queryByRole('button', { name: /^Kommentieren:/ })).toBeNull();

    await userEvent.click(toggle);
    const targets = screen.getAllByRole('button', { name: 'Kommentieren: Text: Klimaschutz' });
    expect(targets).toHaveLength(2);
    expect(await axe(container)).toHaveNoViolations();
    // The background lies under the text although it comes later in reading order.
    const background = screen.getAllByRole('button', { name: 'Kommentieren: Hintergrund' })[0]!;
    expect(Number(targets[0]!.style.zIndex)).toBeGreaterThan(Number(background.style.zIndex));

    await userEvent.click(targets[0]!);
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByRole('textbox'), 'Zu klein{Meta>}{Enter}{/Meta}');
    await waitFor(() => expect(posted).toEqual(['p1:title']));
  });

  it('lists comments whose element or page is gone, but not those of a page still loading', async () => {
    docPages.ids = ['p1', 'p2', 'p3'];
    stubServer({ 'p1:title': 1, 'p1:old': 1, 'gone:title': 3, 'p3:title': 1 });
    render();
    await userEvent.click(await screen.findByRole('button', { name: 'Kommentare (6)' }));
    const dialog = screen.getByRole('dialog', { name: 'Kommentare' });
    const entries = within(dialog)
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(entries).toEqual([
      'Seite 1: Text: Klimaschutz1 Kommentar',
      'Gelöschtes Element 11 Kommentar',
      'Gelöschtes Element 23 Kommentare',
    ]);
    docPages.ids = ['p1', 'p2'];
  });

  it('opens the thread a notification links to and cleans the address', async () => {
    stubServer({ 'p1:title': 1 });
    render(`?element=${encodeURIComponent('p1:title')}&comment=x&fresh=1`);
    expect(
      await screen.findByRole('dialog', { name: 'Kommentare zu Seite 1: Text: Klimaschutz' })
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('search')).toHaveTextContent('?fresh=1'));
  });

  it('gives the focus back on Escape', async () => {
    stubServer({ 'p1:title': 1 });
    render();
    const pin = await screen.findByRole('button', { name: '1 Kommentar zu Text: Klimaschutz' });
    await userEvent.click(pin);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(pin).toHaveFocus());
  });

  it('shows nothing where the design has no comments', async () => {
    server.use(
      http.get(`${API}/comment-counts`, () =>
        HttpResponse.json({ error: 'Kein Zugriff' }, { status: 403 })
      )
    );
    render();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('button')).toBeNull();
  });
});
