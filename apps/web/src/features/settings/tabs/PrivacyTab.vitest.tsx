/**
 * „Deine Daten": „Verwalten" öffnet die Freigaben im Bereich, „Freigabe
 * beenden" ruft die Teilen-Route der Art (hier Chat), „Datenschutz" führt
 * zurück und gibt den Fokus an den Knopf. Eine ausgefallene Quelle wird
 * genannt, nicht verschwiegen.
 */
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { server } from '../../../test/msw-server';

import PrivacyTab from './PrivacyTab';

import { useAuthStore } from '@/stores/authStore';
import { axe, renderWithProviders, screen, waitFor, within } from '@/test-utils';

const SHARES = {
  items: [
    {
      kind: 'chat_thread',
      id: 't1',
      ref: 't1',
      title: 'Kita am Lindenweg',
      changedAt: '2026-11-30T10:00:00.000Z',
      audience: 'angemeldete',
      url: '/chat/geteilt/kita-am-lindenweg-abc123',
    },
  ],
  unavailable: ['notebook'],
};

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

beforeEach(() => {
  useAuthStore.setState({ user: { id: 'u1' } as never });
  server.use(http.get('http://localhost/api/privacy/shares', () => HttpResponse.json(SHARES)));
});

describe('PrivacyTab › Deine Daten', () => {
  it('zeigt die Gruppe mit allen Zeilen und besteht axe', async () => {
    const { container } = renderWithProviders(<PrivacyTab />);
    expect(screen.getByRole('heading', { name: 'Deine Daten' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Exportieren/ })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Verwalten' })).toHaveLength(3);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('öffnet die Freigaben, beendet eine und kehrt mit dem Fokus zurück', async () => {
    let sharedMode: unknown = null;
    server.use(
      http.put('http://localhost/api/chat-service/threads/t1/share-mode', async ({ request }) => {
        sharedMode = await request.json();
        return HttpResponse.json({ success: true, shareMode: 'private' });
      })
    );
    const { user, container } = renderWithProviders(<PrivacyTab />);

    const [manageShares] = screen.getAllByRole('button', { name: 'Verwalten' });
    await user.click(manageShares);

    const heading = await screen.findByRole('heading', { name: 'Geteilte Inhalte' });
    expect(heading).toHaveFocus();
    expect(await screen.findByRole('link', { name: 'Kita am Lindenweg' })).toHaveAttribute(
      'href',
      '/chat/geteilt/kita-am-lindenweg-abc123'
    );
    expect(screen.getByRole('status')).toHaveTextContent('Nicht geladen: Notebook');
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByRole('button', { name: 'Freigabe beenden' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Freigabe beenden' }));
    await waitFor(() => expect(sharedMode).toEqual({ shareMode: 'private' }));

    await user.click(screen.getByRole('button', { name: /Datenschutz/ }));
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: 'Verwalten' })[0]).toHaveFocus()
    );
  });
});
