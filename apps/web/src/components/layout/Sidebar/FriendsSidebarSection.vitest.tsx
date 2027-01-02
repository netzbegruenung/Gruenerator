/** Der Aktivitäts-Dialog spricht mit den Worten des Friends und stößt Groalas Briefing an. */
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { berlinDay } from '@gruenerator/shared/utils';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';

import { FriendsSidebarSection } from './FriendsSidebarSection';

import type * as ChatModule from '@gruenerator/chat';

import { type User, useAuthStore } from '@/stores/authStore';
import { renderWithProviders, screen, waitFor } from '@/test-utils';

const { requestFriendVisitNow } = vi.hoisted(() => ({ requestFriendVisitNow: vi.fn() }));
vi.mock('@gruenerator/chat', async (importOriginal) => ({
  ...(await importOriginal<typeof ChatModule>()),
  requestFriendVisitNow,
}));

const API = 'http://localhost/api/friends';

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

describe('FriendsSidebarSection: Aktivität von Groala', () => {
  it('zeigt Groalas Texte und fragt nach dem Einschalten nach dem Briefing', async () => {
    server.use(
      http.get(API, () =>
        HttpResponse.json({
          friends: [
            {
              id: 'assistenz',
              threadId: null,
              slugSuffix: null,
              threadTitle: null,
              unread: false,
              lastMessageAt: null,
              proactive: false,
              pausedReason: null,
            },
          ],
        })
      ),
      http.get(`${API}/assistenz/activity`, () => HttpResponse.json({ entries: [] })),
      http.put(`${API}/assistenz/settings`, () =>
        HttpResponse.json({
          friendId: 'assistenz',
          proactive: true,
          email: false,
          push: true,
          runHour: null,
          weekdays: [1],
          tone: 'locker',
          readBoards: true,
          cloudFolders: [],
          readCalendar: false,
          connectorId: null,
          lagebild: true,
          partyNews: true,
          hints: true,
          recap: true,
          pausedReason: null,
        })
      )
    );
    const { user } = renderWithProviders(
      <FriendsSidebarSection titleClass="" collapsed={false} onNavigate={() => {}} />
    );

    await user.click(await screen.findByRole('button', { name: 'Aktivität von Groala' }));
    expect(screen.getByText(/Morgens stellt der Friend zusammen/)).toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: 'Groala meldet sich von selbst' }));

    await waitFor(() => expect(requestFriendVisitNow).toHaveBeenCalledTimes(1));
  });
});

describe('FriendsSidebarSection: Jetzt nachsehen', () => {
  const signIn = (is_admin: boolean) =>
    useAuthStore.setState({ user: { id: 'u1', is_admin } as unknown as User });
  afterEach(() => useAuthStore.setState({ user: null }));

  const DAY = 24 * 60 * 60 * 1000;
  async function openActivity(outcome: 'posted' | 'silent' | 'failed', daysAgo = 0) {
    const at = new Date(Date.now() - daysAgo * DAY);
    server.use(
      http.get(API, () =>
        HttpResponse.json({
          friends: [
            {
              id: 'social',
              threadId: null,
              slugSuffix: null,
              threadTitle: null,
              unread: false,
              lastMessageAt: null,
              proactive: true,
              pausedReason: null,
            },
          ],
        })
      ),
      http.get(`${API}/social/activity`, () =>
        HttpResponse.json({
          entries: [
            { day: berlinDay(at), outcome, reason: 'Grund', refs: [], at: at.toISOString() },
          ],
        })
      )
    );
    const { user } = renderWithProviders(
      <FriendsSidebarSection titleClass="" collapsed={false} onNavigate={() => {}} />
    );
    await user.click(await screen.findByRole('button', { name: 'Aktivität von Soli' }));
    await screen.findByText('Grund');
  }
  const button = () => screen.queryByRole('button', { name: 'Jetzt nachsehen' });

  it.each(['posted', 'silent'] as const)(
    'sagt nach dem Tageslauf (%s), dass heute schon nachgesehen wurde',
    async (outcome) => {
      signIn(false);
      await openActivity(outcome);
      expect(button()).not.toBeInTheDocument();
      expect(screen.getByText('Soli hat heute schon nachgesehen.')).toBeInTheDocument();
    }
  );

  it('bietet den Knopf nach einem Lauf von gestern an', async () => {
    signIn(false);
    await openActivity('silent', 1);
    expect(button()).toBeEnabled();
  });

  it('bietet den Knopf nach einem Fehlschlag wieder an', async () => {
    signIn(false);
    await openActivity('failed');
    expect(button()).toBeEnabled();
  });

  it('lässt Admins am selben Tag noch einmal nachsehen', async () => {
    signIn(true);
    await openActivity('posted');
    expect(button()).toBeEnabled();
  });
});

describe('FriendsSidebarSection: Lauf nur mit Hinweisen', () => {
  afterEach(() => useAuthStore.setState({ user: null }));

  it('sagt, dass Groala geschrieben hat, und führt in den Chat', async () => {
    server.use(
      http.get(API, () =>
        HttpResponse.json({
          friends: [
            {
              id: 'assistenz',
              threadId: null,
              slugSuffix: null,
              threadTitle: null,
              unread: false,
              lastMessageAt: null,
              proactive: true,
              pausedReason: null,
            },
          ],
        })
      ),
      http.get(`${API}/assistenz/activity`, () => HttpResponse.json({ entries: [] })),
      http.post(`${API}/assistenz/run`, () =>
        HttpResponse.json({ outcome: 'silent', reason: '1 Hinweis', hinted: true })
      )
    );
    const { user } = renderWithProviders(
      <FriendsSidebarSection titleClass="" collapsed={false} onNavigate={() => {}} />
    );

    await user.click(await screen.findByRole('button', { name: 'Aktivität von Groala' }));
    await user.click(await screen.findByRole('button', { name: 'Jetzt nachsehen' }));

    expect(await screen.findByText('Groala hat dir gerade geschrieben.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chat öffnen' })).toBeInTheDocument();
  });
});
