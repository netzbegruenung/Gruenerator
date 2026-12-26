/**
 * „Chat teilen“ on a chat that holds calendar or meeting content: the note
 * stands above the sharing options and is part of the dialog's description.
 * Sharing itself stays one click.
 */
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { PRIVATE_CONTENT_SHARE_NOTICE } from '../../lib/shareThreadNotice';
import { axe } from '../../test-utils';

import { ShareThreadDialog } from './ShareThreadDialog';

const THREAD_ID = '550e8400-e29b-41d4-a716-446655440001';
// Same origin as the jsdom page, so no CORS preflight reaches the handlers.
const API = `${window.location.origin}/api`;
const BASE = `${API}/chat-service/threads`;

const server = setupServer();

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: API, authMode: 'cookie' }));
  server.listen({ onUnhandledRequest: 'error' });
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const thread = (extra: object) => ({
  id: THREAD_ID,
  slugSuffix: 'abc234',
  title: 'Wochenplan',
  ownerName: null,
  accessLevel: 'owner',
  shareMode: 'private',
  agentId: 'gruenerator-universal',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  ...extra,
});

function serve({
  resolve = () => HttpResponse.json(thread({})),
  shares = [],
}: {
  resolve?: () => Response | Promise<Response>;
  shares?: object[];
} = {}) {
  const writes: { url: string; body: unknown }[] = [];
  const record = async ({ request }: { request: Request }) => {
    writes.push({ url: request.url, body: await request.json() });
  };
  server.use(
    http.get(`${BASE}/shared/resolve/:id`, resolve),
    http.get(`${BASE}/sharing/user-groups`, () =>
      HttpResponse.json([{ id: 'g1', name: 'KV Musterstadt', role: 'member' }])
    ),
    http.get(`${BASE}/:id/group-shares`, () => HttpResponse.json(shares)),
    http.post(`${BASE}/:id/group-shares`, async (info) => {
      await record(info);
      return HttpResponse.json({ success: true });
    }),
    http.put(`${BASE}/:id/share-mode`, async (info) => {
      await record(info);
      return HttpResponse.json({ shareMode: 'authenticated', slugSuffix: 'abc234', title: 'T' });
    })
  );
  return writes;
}

function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const dialog = (isOpen: boolean) => (
    <QueryClientProvider client={client}>
      <ShareThreadDialog threadId={THREAD_ID} open={isOpen} onOpenChange={() => {}} />
    </QueryClientProvider>
  );
  const view = render(dialog(true));
  return { ...userEvent.setup(), setOpen: (isOpen: boolean) => view.rerender(dialog(isOpen)) };
}

const group = () => screen.findByRole('button', { name: /KV Musterstadt/ });
const linkSwitch = () => screen.getByRole('switch', { name: 'Link-Freigabe' });

describe('ShareThreadDialog: calendar and meeting content', () => {
  it('shows the note above the sharing options before anything is clicked', async () => {
    const writes = serve({
      resolve: () => HttpResponse.json(thread({ holdsPrivateContent: true })),
    });
    open();

    const note = await screen.findByText(PRIVATE_CONTENT_SHARE_NOTICE);
    expect(
      note.compareDocumentPosition(linkSwitch()) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(PRIVATE_CONTENT_SHARE_NOTICE);
    await group();
    expect(writes).toEqual([]);
    expect(
      await axe(document.body, { rules: { region: { enabled: false } } })
    ).toHaveNoViolations();
  });

  it('keeps the note on a chat that is already shared', async () => {
    serve({
      resolve: () =>
        HttpResponse.json(thread({ holdsPrivateContent: true, shareMode: 'authenticated' })),
      shares: [{ groupId: 'g1', groupName: 'KV Musterstadt', mode: 'write', sharedAt: 'x' }],
    });
    open();

    expect(await screen.findByText(PRIVATE_CONTENT_SHARE_NOTICE)).toBeInTheDocument();
    expect(await screen.findByText('Geteilt')).toBeInTheDocument();
    expect(linkSwitch()).toBeChecked();
  });

  it.each([
    ['unmarked', { holdsPrivateContent: false }],
    ['from a server without the field', {}],
  ])('shows no note for a chat %s', async (_, extra) => {
    serve({ resolve: () => HttpResponse.json(thread(extra)) });
    open();

    await group();
    await waitFor(() => expect(linkSwitch()).toBeEnabled());
    expect(screen.queryByText(PRIVATE_CONTENT_SHARE_NOTICE)).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription('');
  });

  it('offers no project to click while the flag is still unknown', async () => {
    let answer: (res: Response) => void = () => {};
    serve({ resolve: () => new Promise<Response>((done) => (answer = done)) });
    open();

    await new Promise((done) => setTimeout(done, 100));
    expect(screen.queryByRole('button', { name: /KV Musterstadt/ })).not.toBeInTheDocument();
    expect(screen.queryByText(PRIVATE_CONTENT_SHARE_NOTICE)).not.toBeInTheDocument();
    expect(linkSwitch()).toBeDisabled();

    answer(HttpResponse.json(thread({ holdsPrivateContent: true })));
    expect(await screen.findByText(PRIVATE_CONTENT_SHARE_NOTICE)).toBeInTheDocument();
    expect(await group()).toBeInTheDocument();
  });

  it('shares by link and with a project in one click each', async () => {
    const writes = serve({
      resolve: () => HttpResponse.json(thread({ holdsPrivateContent: true })),
    });
    const user = open();
    await screen.findByText(PRIVATE_CONTENT_SHARE_NOTICE);

    await user.click(linkSwitch());
    await user.click(await group());

    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes.map((w) => w.body)).toEqual([
      { shareMode: 'authenticated' },
      { groupId: 'g1', mode: 'write' },
    ]);
  });

  it('starts every opening as unknown, not with the cached answer', async () => {
    serve({ resolve: () => HttpResponse.json(thread({ holdsPrivateContent: false })) });
    const { setOpen } = open();
    await group();
    await waitFor(() => expect(linkSwitch()).toBeEnabled());

    setOpen(false);
    // A turn in between read the calendar. Opening asks twice (mount and
    // `reload()`), so every held request gets the answer.
    const held: ((res: Response) => void)[] = [];
    serve({ resolve: () => new Promise<Response>((done) => held.push(done)) });
    setOpen(true);

    await new Promise((done) => setTimeout(done, 100));
    expect(screen.queryByRole('button', { name: /KV Musterstadt/ })).not.toBeInTheDocument();
    expect(linkSwitch()).toBeDisabled();

    for (const done of held) done(HttpResponse.json(thread({ holdsPrivateContent: true })));
    expect(await screen.findByText(PRIVATE_CONTENT_SHARE_NOTICE)).toBeInTheDocument();
    expect(await group()).toBeInTheDocument();
    expect(linkSwitch()).toBeEnabled();
  });

  it('leaves sharing usable and claims nothing when the thread cannot be loaded', async () => {
    serve({ resolve: () => new HttpResponse(null, { status: 500 }) });
    open();

    expect(await group()).toBeInTheDocument();
    await waitFor(() => expect(linkSwitch()).toBeEnabled());
    expect(screen.queryByText(PRIVATE_CONTENT_SHARE_NOTICE)).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription('');
  });

  it('keeps the note when a later reload fails', async () => {
    let calls = 0;
    serve({
      resolve: () =>
        calls++ === 0
          ? HttpResponse.json(thread({ holdsPrivateContent: true }))
          : new HttpResponse(null, { status: 500 }),
    });
    const user = open();
    await screen.findByText(PRIVATE_CONTENT_SHARE_NOTICE);

    await user.click(linkSwitch());

    await waitFor(() => expect(calls).toBe(2));
    await new Promise((done) => setTimeout(done, 100));
    expect(screen.getByText(PRIVATE_CONTENT_SHARE_NOTICE)).toBeInTheDocument();
  });
});
