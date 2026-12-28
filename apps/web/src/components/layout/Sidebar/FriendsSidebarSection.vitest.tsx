/** Der Aktivitäts-Dialog spricht mit den Worten des Friends und stößt Groalas Briefing an. */
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';

import { FriendsSidebarSection } from './FriendsSidebarSection';

import type * as ChatModule from '@gruenerator/chat';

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
