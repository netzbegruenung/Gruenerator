/**
 * The tab is the one place a person sees what the Grünerator keeps about them.
 * Three things must hold: the list renders what the contract returns (kind
 * chip and text), the empty state tells them how memories come to exist,
 * and a failing endpoint says so instead of showing an empty list as truth.
 */
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';

import MemoriesSection from './MemoriesSection';

import { useAuthStore } from '@/stores/authStore';
import { axe, renderWithProviders, screen, waitFor, within } from '@/test-utils';

const LIST = 'http://localhost/api/memory';
const PROFILE = 'http://localhost/api/auth/profile';

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  useAuthStore.setState({ user: { id: 'u1' } as never });
  server.use(http.get(PROFILE, () => HttpResponse.json({ id: 'u1', memory_enabled: true })));
});

afterEach(() => {
  server.resetHandlers();
});

const ROWS = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    kind: 'anweisung',
    text: 'Immer in der Sie-Form schreiben.',
    source: 'chat',
    origin: 'chat',
    created_at: '2026-08-12T10:00:00.000Z',
    updated_at: '2026-08-12T10:00:00.000Z',
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    kind: 'fakt',
    text: 'Schreibt für den Kreisverband Köln.',
    source: 'manual',
    origin: 'manual',
    created_at: '2026-07-03T08:00:00.000Z',
    updated_at: '2026-07-03T08:00:00.000Z',
  },
];

describe('MemoriesSection', () => {
  it('renders every memory with its kind and passes axe', async () => {
    server.use(http.get(LIST, () => HttpResponse.json({ memories: ROWS })));
    const { container } = renderWithProviders(<MemoriesSection />);

    expect(await screen.findByText('Immer in der Sie-Form schreiben.')).toBeInTheDocument();
    expect(screen.getByText('Schreibt für den Kreisverband Köln.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Erinnerungen' })).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    // Kind chips on the rows (the filter buttons carry the same words, hence ≥).
    expect(screen.getAllByText('Anweisung').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/^Manuell/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Gedächtnis einschalten' })).toBeInTheDocument();

    expect(await axe(container)).toHaveNoViolations();
  });

  it('explains how memories come to exist when there are none', async () => {
    server.use(http.get(LIST, () => HttpResponse.json({ memories: [] })));
    renderWithProviders(<MemoriesSection />);
    expect(await screen.findByText(/merk dir/)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Erinnerungen durchsuchen...')).not.toBeInTheDocument();
  });

  it('shows the server message instead of an empty list when the list fails', async () => {
    server.use(
      http.get(LIST, () =>
        HttpResponse.json(
          { message: 'Das Gedächtnis ist gerade nicht erreichbar.' },
          { status: 500 }
        )
      )
    );
    renderWithProviders(<MemoriesSection />);
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Das Gedächtnis ist gerade nicht erreichbar.'
      )
    );
  });

  it('persists the switch through the profile update', async () => {
    server.use(http.get(LIST, () => HttpResponse.json({ memories: [] })));
    let sent: unknown = null;
    server.use(
      http.put(PROFILE, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ success: true, profile: { id: 'u1', memory_enabled: false } });
      })
    );
    const { user } = renderWithProviders(<MemoriesSection />);
    const toggle = await screen.findByRole('switch', { name: 'Gedächtnis einschalten' });
    await waitFor(() => expect(toggle).toBeEnabled());
    await user.click(toggle);
    await waitFor(() => expect(sent).toEqual({ memory_enabled: false }));
  });

  it('starts with „Von selbst merken" on and persists switching it off through the profile update', async () => {
    server.use(http.get(LIST, () => HttpResponse.json({ memories: [] })));
    let sent: unknown = null;
    server.use(
      http.put(PROFILE, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({
          success: true,
          profile: { id: 'u1', memory_auto_enabled: false },
        });
      })
    );
    const { user } = renderWithProviders(<MemoriesSection />);
    const toggle = await screen.findByRole('switch', { name: 'Von selbst merken einschalten' });
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).toBeChecked();
    await user.click(toggle);
    await waitFor(() => expect(sent).toEqual({ memory_auto_enabled: false }));
  });

  it('locks „Von selbst merken" while the Gedächtnis is off', async () => {
    server.use(
      http.get(LIST, () => HttpResponse.json({ memories: [] })),
      http.get(PROFILE, () =>
        HttpResponse.json({
          success: true,
          user: { id: 'u1', memory_enabled: false, memory_auto_enabled: true },
        })
      )
    );
    renderWithProviders(<MemoriesSection />);
    const toggle = await screen.findByRole('switch', { name: 'Von selbst merken einschalten' });
    // useProfile serves placeholderData (no memory_enabled → reads as on)
    // until the real profile lands — wait for that, not just for „enabled".
    // The contract body is `{ success, user }`.
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Gedächtnis einschalten' })).not.toBeChecked()
    );
    expect(toggle).toBeDisabled();
    expect(toggle).not.toBeChecked();
  });

  it('filters the automatic entries', async () => {
    const auto = {
      ...ROWS[1],
      id: '44444444-4444-4444-8444-444444444444',
      text: 'Lebt in Graz.',
      source: 'chat',
      origin: 'auto',
    };
    server.use(http.get(LIST, () => HttpResponse.json({ memories: [...ROWS, auto] })));
    const { user } = renderWithProviders(<MemoriesSection />);
    await screen.findByText('Lebt in Graz.');
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Nach Art filtern' })).getByRole('radio', {
        name: 'Automatisch',
      })
    );
    expect(screen.getByText('Lebt in Graz.')).toBeInTheDocument();
    expect(screen.queryByText('Immer in der Sie-Form schreiben.')).not.toBeInTheDocument();
    expect(screen.queryByText('Schreibt für den Kreisverband Köln.')).not.toBeInTheDocument();
  });

  it('filters by kind client-side', async () => {
    server.use(http.get(LIST, () => HttpResponse.json({ memories: ROWS })));
    const { user } = renderWithProviders(<MemoriesSection />);
    await screen.findByText('Immer in der Sie-Form schreiben.');
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Nach Art filtern' })).getByRole('radio', {
        name: 'Fakt',
      })
    );
    expect(screen.queryByText('Immer in der Sie-Form schreiben.')).not.toBeInTheDocument();
    expect(screen.getByText('Schreibt für den Kreisverband Köln.')).toBeInTheDocument();
  });

  it('labels each row by its origin', async () => {
    const imported = {
      ...ROWS[1],
      id: '33333333-3333-4333-8333-333333333333',
      text: 'Arbeitet zu Verkehrspolitik.',
      origin: 'import',
    };
    const auto = {
      ...ROWS[1],
      id: '44444444-4444-4444-8444-444444444444',
      text: 'Lebt in Graz.',
      source: 'chat',
      origin: 'auto',
    };
    server.use(http.get(LIST, () => HttpResponse.json({ memories: [...ROWS, imported, auto] })));
    renderWithProviders(<MemoriesSection />);
    await screen.findByText('Arbeitet zu Verkehrspolitik.');
    expect(screen.getByText(/^Importiert ·/)).toBeInTheDocument();
    expect(screen.getByText(/^Automatisch ·/)).toBeInTheDocument();
    expect(screen.getByText(/^Manuell ·/)).toBeInTheDocument();
  });

  it('offers the import even when there are no memories yet', async () => {
    server.use(http.get(LIST, () => HttpResponse.json({ memories: [] })));
    renderWithProviders(<MemoriesSection />);
    expect(await screen.findByRole('button', { name: 'Importieren' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Exportieren' })).not.toBeInTheDocument();
  });

  it('copies every memory as a Markdown list grouped by kind', async () => {
    server.use(http.get(LIST, () => HttpResponse.json({ memories: ROWS })));
    const { user } = renderWithProviders(<MemoriesSection />);
    await screen.findByText('Immer in der Sie-Form schreiben.');
    // After setup: user-event installs its own clipboard stub.
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(screen.getByRole('button', { name: 'Kopieren' }));
    expect(writeText).toHaveBeenCalledWith(
      '## Anweisungen\n\n- Immer in der Sie-Form schreiben.\n\n## Fakten\n\n- Schreibt für den Kreisverband Köln.'
    );
  });

  it('badges a project entry with its project name', async () => {
    const projectEntry = {
      ...ROWS[1],
      id: '55555555-5555-4555-8555-555555555555',
      text: 'Kampagne läuft bis März.',
      groupId: '66666666-6666-4666-8666-666666666666',
    };
    server.use(
      http.get(LIST, () => HttpResponse.json({ memories: [...ROWS, projectEntry] })),
      http.get('http://localhost/api/auth/groups', () =>
        HttpResponse.json({
          success: true,
          groups: [
            {
              id: '66666666-6666-4666-8666-666666666666',
              name: 'KV Köln',
              role: 'member',
              isAdmin: false,
            },
          ],
        })
      )
    );
    renderWithProviders(<MemoriesSection />);
    await screen.findByText('Kampagne läuft bis März.');
    expect(await screen.findByText('Fakt · KV Köln')).toBeInTheDocument();
  });
});
