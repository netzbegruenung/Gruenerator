/**
 * FriendsInsightsTab — filters (Land, Landesverband, Zeitraum) and the rates table.
 */
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { beforeAll, describe, expect, it } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen, userEvent, waitFor } from '../../../test-utils';

import FriendsInsightsTab from './FriendsInsightsTab';

const URL = 'http://localhost/api/friends/insights';

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
  // Radix Select braucht Pointer-Capture, das jsdom nicht kennt.
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
});

describe('FriendsInsightsTab', () => {
  it('renders filters and the rates table', async () => {
    server.use(
      http.get(URL, () =>
        HttpResponse.json({
          rows: [
            {
              kind: 'bund',
              topic: 'klima',
              suggestions: 20,
              people: 6,
              reacted: 10,
              rejected: 2,
              posted: 4,
            },
          ],
        })
      )
    );
    const { container } = renderWithProviders(<FriendsInsightsTab />);

    expect(screen.getByRole('combobox', { name: 'Land' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Landesverband' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Zeitraum' })).toBeInTheDocument();

    expect(await screen.findByRole('cell', { name: 'Klima & Umwelt' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '50 %' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '10 %' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '20 %' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Personen' })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('explains an empty answer', async () => {
    server.use(http.get(URL, () => HttpResponse.json({ rows: [] })));
    renderWithProviders(<FriendsInsightsTab />);
    expect(
      await screen.findByText('Noch zu wenig Daten — Zeilen erscheinen ab 5 Personen.')
    ).toBeInTheDocument();
  });

  it('sends landesverband=HE after choosing Hessen', async () => {
    const seen: string[] = [];
    server.use(
      http.get(URL, ({ request }) => {
        seen.push(new globalThis.URL(request.url).search);
        return HttpResponse.json({ rows: [] });
      })
    );
    renderWithProviders(<FriendsInsightsTab />);
    await screen.findByText(/Noch zu wenig Daten/);

    await userEvent.click(screen.getByRole('combobox', { name: 'Landesverband' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Hessen' }));

    await waitFor(() => expect(seen.some((q) => q.includes('landesverband=HE'))).toBe(true));
    expect(seen[0]).not.toContain('landesverband');
    expect(seen[0]).toContain('locale=de-DE');
  });
});
