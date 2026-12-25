import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { http, HttpResponse } from 'msw';
import { beforeAll, describe, expect, it } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders, screen, userEvent } from '../../../test-utils';

import ServerMemoryTab from './ServerMemoryTab';

import type { ServerMemoryResponse } from '@gruenerator/contracts';

const URL = 'http://localhost/api/auth/admin/server-memory';
const T = Date.UTC(2026, 11, 24, 12);
const STEP = 5 * 60_000;

const response: ServerMemoryResponse = {
  from: T,
  to: T + 3 * STEP,
  stepMinutes: 5,
  workers: [
    {
      slot: 1,
      currentRssMb: 2048,
      restarts: [T + STEP],
      points: [
        { t: T, rssMb: 7168, heapAfterGcMb: 1024, syncs: ['landesverbaende:TH'] },
        { t: T + STEP, rssMb: null, heapAfterGcMb: null, syncs: [] },
        { t: T + 2 * STEP, rssMb: 2048, heapAfterGcMb: null, syncs: [] },
      ],
    },
    { slot: 2, currentRssMb: null, restarts: [], points: [] },
  ],
};

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

describe('ServerMemoryTab', () => {
  it('shows current and peak memory, the values as a table, and passes axe', async () => {
    server.use(http.get(URL, () => HttpResponse.json(response)));
    const { container } = renderWithProviders(<ServerMemoryTab />);

    expect(await screen.findByText('7,00 GB')).toBeInTheDocument();
    expect(screen.getByText('Jetzt 2,00 GB')).toBeInTheDocument();
    expect(screen.getByText('Meldet sich nicht mehr')).toBeInTheDocument();

    await userEvent.click(screen.getAllByText('Daten als Tabelle')[0]!);
    expect(await screen.findByRole('cell', { name: 'landesverbaende:TH' })).toBeInTheDocument();
    // Header plus the two steps with a value; the gap is left out.
    expect(screen.getAllByRole('row')).toHaveLength(3);

    expect(await axe(container)).toHaveNoViolations();
  });

  it('asks for the chosen range', async () => {
    const ranges: (string | null)[] = [];
    server.use(
      http.get(URL, ({ request }) => {
        ranges.push(new global.URL(request.url).searchParams.get('range'));
        return HttpResponse.json(response);
      })
    );
    renderWithProviders(<ServerMemoryTab />);
    await screen.findByText('7,00 GB');
    await userEvent.click(screen.getByText('14 Tage'));
    await expect.poll(() => ranges).toEqual(['24h', '14d']);
  });

  it('says so when nothing was measured yet, and when loading fails', async () => {
    server.use(http.get(URL, () => HttpResponse.json({ ...response, workers: [] })));
    const { unmount } = renderWithProviders(<ServerMemoryTab />);
    expect(await screen.findByText(/Noch keine Messwerte/)).toBeInTheDocument();
    unmount();

    server.use(
      http.get(URL, () => HttpResponse.json({ success: false, message: 'x' }, { status: 500 }))
    );
    renderWithProviders(<ServerMemoryTab />);
    expect(await screen.findByText(/konnte nicht geladen werden/)).toBeInTheDocument();
  });
});
