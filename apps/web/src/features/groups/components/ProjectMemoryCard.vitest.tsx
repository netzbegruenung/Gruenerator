/**
 * Projekt-Gedächtnis on the project page: the card shows only the person's
 * entries for THIS project (never general ones, never another project's),
 * and a new entry is created with the project's id.
 */
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { server } from '../../../test/msw-server';

import { ProjectMemoryCard } from './ProjectMemoryCard';

import { useAuthStore } from '@/stores/authStore';
import { axe, renderWithProviders, screen, userEvent, waitFor } from '@/test-utils';

const LIST = 'http://localhost/api/memory';
const G1 = '33333333-3333-4333-8333-333333333333';
const G2 = '44444444-4444-4444-8444-444444444444';

const memory = (id: string, text: string, groupId: string | null) => ({
  id,
  kind: 'fakt',
  text,
  source: 'manual',
  origin: 'manual',
  groupId,
  created_at: '2026-12-01T10:00:00.000Z',
  updated_at: '2026-12-01T10:00:00.000Z',
});

const ROWS = [
  memory('11111111-1111-4111-8111-111111111111', 'Allgemeiner Fakt.', null),
  memory('22222222-2222-4222-8222-222222222222', 'Kampagne läuft bis März.', G1),
  memory('55555555-5555-4555-8555-555555555555', 'Fakt aus anderem Projekt.', G2),
];

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  useAuthStore.setState({ user: { id: 'u1' } as never });
});

afterEach(() => {
  server.resetHandlers();
});

describe('ProjectMemoryCard', () => {
  it('lists only this project’s entries and passes axe', async () => {
    server.use(http.get(LIST, () => HttpResponse.json({ memories: ROWS })));
    const { container } = renderWithProviders(<ProjectMemoryCard groupId={G1} />);

    expect(await screen.findByText('Kampagne läuft bis März.')).toBeInTheDocument();
    expect(screen.queryByText('Allgemeiner Fakt.')).not.toBeInTheDocument();
    expect(screen.queryByText('Fakt aus anderem Projekt.')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Gedächtnis' })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('creates a new entry for this project', async () => {
    let posted: unknown = null;
    server.use(
      http.get(LIST, () => HttpResponse.json({ memories: [] })),
      http.post(LIST, async ({ request }) => {
        posted = await request.json();
        return HttpResponse.json({
          memory: memory('66666666-6666-4666-8666-666666666666', 'Immer mit #KVKöln.', G1),
          duplicate: false,
        });
      })
    );
    renderWithProviders(<ProjectMemoryCard groupId={G1} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Erinnerung hinzufügen' }));
    await userEvent.type(
      screen.getByLabelText('Neue Erinnerung für dieses Projekt'),
      'Immer mit #KVKöln.'
    );
    await userEvent.click(screen.getByRole('button', { name: /Speichern/ }));

    await waitFor(() =>
      expect(posted).toEqual({ kind: 'anweisung', text: 'Immer mit #KVKöln.', groupId: G1 })
    );
  });
});
