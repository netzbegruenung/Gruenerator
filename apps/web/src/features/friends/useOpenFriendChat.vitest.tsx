/** Der eine Weg in den Chat eines Friends, auf Wunsch mit einem Entwurf im Eingabefeld. */
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { useLocation } from 'react-router-dom';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { server } from '../../test/msw-server';

import { useOpenFriendChat } from './useOpenFriendChat';

import { renderWithProviders, screen, waitFor } from '@/test-utils';

const { info, error } = vi.hoisted(() => ({ info: vi.fn(), error: vi.fn() }));
vi.mock('@gruenerator/ui', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  toast: { info, error },
}));

const DRAFT_KEY = 'gruenerator:chat-draft:thread-1';
const draft = () => {
  const raw = localStorage.getItem(DRAFT_KEY);
  return raw ? (JSON.parse(raw) as { text: string }).text : null;
};

function Probe() {
  const { open } = useOpenFriendChat();
  return (
    <>
      <span data-testid="path">{useLocation().pathname}</span>
      <button onClick={() => open('social', 'Vorschlag')}>Mit Soli posten</button>
    </>
  );
}

const serve = (response: () => Response) =>
  server.use(http.post('http://localhost/api/friends/social/thread', response));
const thread = () =>
  HttpResponse.json({ threadId: 'thread-1', slugSuffix: 'abc123', threadTitle: 'Soli' });

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});
beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

it('öffnet den Chat und legt den Entwurf dort ab', async () => {
  serve(thread);
  const { user } = renderWithProviders(<Probe />, { route: '/friends' });
  await user.click(screen.getByRole('button'));
  await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/chat/soli-abc123'));
  expect(draft()).toBe('Vorschlag');
  expect(info).not.toHaveBeenCalled();
});

it('lässt einen angefangenen Text stehen und sagt es', async () => {
  localStorage.setItem(DRAFT_KEY, JSON.stringify({ text: 'Mein Text', savedAt: Date.now() }));
  serve(thread);
  const { user } = renderWithProviders(<Probe />, { route: '/friends' });
  await user.click(screen.getByRole('button'));
  await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/chat/soli-abc123'));
  expect(draft()).toBe('Mein Text');
  expect(info).toHaveBeenCalledWith('Im Chat steht noch ein Text von dir.');
});

it('bleibt bei einem Fehler auf der Seite', async () => {
  serve(() => HttpResponse.json({ message: 'x' }, { status: 500 }));
  const { user } = renderWithProviders(<Probe />, { route: '/friends' });
  await user.click(screen.getByRole('button'));
  await waitFor(() => expect(error).toHaveBeenCalledWith('Der Chat ließ sich nicht öffnen.'));
  expect(screen.getByTestId('path')).toHaveTextContent('/friends');
  expect(draft()).toBeNull();
});
