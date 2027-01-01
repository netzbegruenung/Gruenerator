import { type BoardComment } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders } from '../../../test-utils';

import { WhiteboardCommentPins } from './WhiteboardCommentPins';

import type { WhiteboardOverlayApi } from '@gruenerator/canvas-editor/whiteboard';

vi.mock('./UserMentionPopover', () => ({ UserMentionPopover: () => null }));

// The Yjs codec is the editor's concern; the pins only need which elements exist.
vi.mock('@gruenerator/shared/boards/whiteboardDoc', () => ({
  whiteboardElementIndex: () =>
    new Map([
      ['sticky-1', { kind: 'Haftnotiz', text: 'Idee' }],
      ['shape-1', { kind: 'Element', text: null }],
    ]),
}));

const BOARD = 'b1';
const COUNTS_URL = `http://localhost/api/board-comments/${BOARD}/comment-counts`;
const threadUrl = (id: string) =>
  `http://localhost/api/board-comments/${BOARD}/cards/${id}/comments`;

const comment = (id: string, cardId: string, text: string): BoardComment => ({
  id,
  board_id: BOARD,
  card_id: cardId,
  parent_id: null,
  user_id: 'u2',
  content: null,
  blocks: [{ type: 'text', text }],
  mentioned_user_ids: [],
  is_edited: false,
  edited_at: null,
  created_at: '2026-09-30T10:00:00Z',
  updated_at: '2026-09-30T10:00:00Z',
  author_name: 'Aileen Lorenz',
  author_avatar_robot_id: 1,
  reactions: [],
  reactionSummaries: [],
  replies: [],
  reply_count: 0,
});

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

function overlayFor(
  camera: { x: number; y: number; zoom: number },
  selectedElementId: string | null = null,
  rects: Record<string, { x: number; y: number; width: number; height: number }> = {
    'sticky-1': { x: 100, y: 50, width: 80, height: 60 },
  }
): WhiteboardOverlayApi {
  return {
    camera,
    selectedElementId,
    readOnly: false,
    elementScreenRect: (id) => {
      const rect = rects[id];
      return rect
        ? {
            x: rect.x * camera.zoom,
            y: rect.y * camera.zoom,
            width: rect.width * camera.zoom,
            height: rect.height * camera.zoom,
          }
        : null;
    },
  };
}

function stubServer(counts: Record<string, number>) {
  server.use(
    http.get(COUNTS_URL, () => HttpResponse.json({ counts })),
    http.get(threadUrl('sticky-1'), () => HttpResponse.json([comment('c1', 'sticky-1', 'Erster')])),
    http.get(threadUrl('gone-1'), () => HttpResponse.json([comment('c2', 'gone-1', 'Alt')]))
  );
}

const ydoc = new Y.Doc();
const user = { id: 'me', name: 'Moritz', avatarRobotId: 1 };

function view(overlay: WhiteboardOverlayApi) {
  return (
    <Routes>
      <Route
        path="/boards/:id"
        element={
          <WhiteboardCommentPins overlay={overlay} ydoc={ydoc} boardId={BOARD} user={user} />
        }
      />
    </Routes>
  );
}

const render = (overlay: WhiteboardOverlayApi) =>
  renderWithProviders(view(overlay), { route: `/boards/${BOARD}` });

describe('WhiteboardCommentPins', () => {
  it('shows a pin with the count at the element top-right and follows the camera', async () => {
    stubServer({ 'sticky-1': 3 });
    const { rerender } = render(overlayFor({ x: 0, y: 0, zoom: 1 }));
    const pin = await screen.findByRole('button', { name: '3 Kommentare zu Haftnotiz „Idee“' });
    expect(pin).toHaveStyle({ left: '180px', top: '50px' });

    rerender(view(overlayFor({ x: 0, y: 0, zoom: 2 })));
    expect(screen.getByRole('button', { name: '3 Kommentare zu Haftnotiz „Idee“' })).toHaveStyle({
      left: '360px',
      top: '100px',
    });
  });

  it('opens the thread on click and closes it with Escape, returning focus to the pin', async () => {
    stubServer({ 'sticky-1': 1 });
    const { user: u } = render(overlayFor({ x: 0, y: 0, zoom: 1 }));
    const pin = await screen.findByRole('button', { name: '1 Kommentar zu Haftnotiz „Idee“' });
    await u.click(pin);
    const dialog = await screen.findByRole('dialog', { name: 'Kommentare zu Haftnotiz „Idee“' });
    expect(await within(dialog).findByText('Erster')).toBeInTheDocument();
    await u.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(pin).toHaveFocus();
  });

  it('lists comments of deleted elements and opens their thread', async () => {
    stubServer({ 'sticky-1': 1, 'gone-1': 2 });
    const { user: u, container } = render(overlayFor({ x: 0, y: 0, zoom: 1 }));
    const toggle = await screen.findByRole('button', {
      name: 'Kommentare zu gelöschten Elementen (1)',
    });
    await u.click(toggle);
    const list = await screen.findByRole('dialog', { name: 'Kommentare zu gelöschten Elementen' });
    expect(await axe(container)).toHaveNoViolations();
    await u.click(within(list).getByRole('button', { name: /Gelöschtes Element 1/ }));
    expect(await within(list).findByText('Alt')).toBeInTheDocument();
  });

  it('offers "Kommentieren" for the selected element and still shows pins to viewers', async () => {
    stubServer({ 'sticky-1': 1 });
    const overlay = { ...overlayFor({ x: 0, y: 0, zoom: 1 }, 'sticky-1'), readOnly: true };
    const { user: u } = render(overlay);
    await screen.findByRole('button', { name: '1 Kommentar zu Haftnotiz „Idee“' });
    await u.click(screen.getByRole('button', { name: 'Kommentieren' }));
    expect(
      await screen.findByRole('dialog', { name: /Kommentare zu Haftnotiz/ })
    ).toBeInTheDocument();
  });

  it('draws no pin for an element that is not on screen', async () => {
    stubServer({ 'shape-1': 2 });
    render(overlayFor({ x: 0, y: 0, zoom: 1 }));
    await waitFor(() => expect(screen.getByTestId('whiteboard-comment-layer')).toBeInTheDocument());
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('button', { name: /Kommentare zu/ })).toBeNull();
  });

  it('follows an element that moves while the camera stays put', async () => {
    stubServer({ 'sticky-1': 3 });
    const camera = { x: 0, y: 0, zoom: 1 };
    const { rerender } = render(overlayFor(camera));
    const name = '3 Kommentare zu Haftnotiz „Idee“';
    expect(await screen.findByRole('button', { name })).toHaveStyle({ left: '180px', top: '50px' });

    rerender(
      view(overlayFor(camera, null, { 'sticky-1': { x: 300, y: 200, width: 80, height: 60 } }))
    );
    expect(screen.getByRole('button', { name })).toHaveStyle({ left: '380px', top: '200px' });
  });

  it('keeps an open thread in place when its element leaves the screen', async () => {
    stubServer({ 'sticky-1': 1 });
    const { user: u, rerender } = render(overlayFor({ x: 0, y: 0, zoom: 1 }));
    await u.click(await screen.findByRole('button', { name: '1 Kommentar zu Haftnotiz „Idee“' }));
    const dialog = await screen.findByRole('dialog', { name: 'Kommentare zu Haftnotiz „Idee“' });
    const left = dialog.style.left;

    rerender(view(overlayFor({ x: 0, y: 0, zoom: 1 }, null, {})));
    const still = screen.getByRole('dialog', { name: 'Kommentare zu Haftnotiz „Idee“' });
    expect(still.style.left).toBe(left);
    await u.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
