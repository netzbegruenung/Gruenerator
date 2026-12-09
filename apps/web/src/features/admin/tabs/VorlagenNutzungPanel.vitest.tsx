/**
 * VorlagenNutzungPanel — the art chips hand-write `aria-pressed`, so axe runs
 * here. A Vorlage without a title must not show a stranger's private one.
 */
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { beforeAll, describe, expect, it } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen, userEvent, within } from '../../../test-utils';

import { VorlagenNutzungPanel } from './VorlagenNutzungPanel';

import type { GetVorlagenNutzungResponseDto } from '@gruenerator/contracts';

const URL = 'http://localhost/api/auth/admin/statistics/vorlagen';

const RESPONSE: GetVorlagenNutzungResponseDto = {
  success: true,
  from: '2026-12-01',
  to: '2026-12-31',
  since: '2026-12-11',
  generated_at: '2026-12-11T12:00:00.000Z',
  items: [
    { art: 'sharepic', id: 'klima', titel: 'Klima-Karussell', locale: 'de-AT', count: 12 },
    { art: 'seite', id: 'zitat', titel: 'Zitat', locale: 'de-DE', count: 5 },
    {
      art: 'nutzer',
      id: '0b9c2f6e-2c1d-4f2a-9a43-5d6c7e8f9a01',
      titel: null,
      locale: null,
      count: 2,
    },
    { art: 'privat', id: '', titel: null, locale: null, count: 1 },
  ],
};

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

describe('VorlagenNutzungPanel', () => {
  it('ranks the Vorlagen, filters by art and passes axe', async () => {
    server.use(http.get(URL, () => HttpResponse.json(RESPONSE)));
    const { container } = renderWithProviders(<VorlagenNutzungPanel from="2026-12-01" />);

    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.textContent)).toEqual([
      'Klima-KarussellSharepic-VorlageAT12',
      'ZitatSeiteDE5',
      'Nicht mehr öffentlichÖffentliche Vorlage–2',
      'Eigene oder nicht öffentliche VorlagenNicht öffentlich–1',
    ]);
    expect(screen.getByRole('button', { name: 'Alle · 20' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    await userEvent.click(screen.getByRole('button', { name: 'Seite · 5' }));
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(within(table).getByText('Zitat')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('says so when nothing was used', async () => {
    server.use(http.get(URL, () => HttpResponse.json({ ...RESPONSE, since: null, items: [] })));
    renderWithProviders(<VorlagenNutzungPanel />);
    expect(
      await screen.findByText('In diesem Zeitraum wurde keine Vorlage übernommen.')
    ).toBeInTheDocument();
  });
});
