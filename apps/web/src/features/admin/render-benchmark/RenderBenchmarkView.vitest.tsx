import { type RenderBenchmarkJob } from '@gruenerator/contracts';
import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeAll, describe, expect, it } from 'vitest';

import { server } from '../../../test/msw-server';
import { axe, renderWithProviders } from '../../../test-utils';

import RenderBenchmarkView from './RenderBenchmarkView';

const BASE = 'http://localhost/api/auth/admin/render-benchmark';
const ID = '6b0f5c3e-1d2a-4b8e-9c1f-2a3b4c5d6e7f';

function job(overrides: Partial<RenderBenchmarkJob> = {}): RenderBenchmarkJob {
  return {
    id: ID,
    status: 'completed',
    durationSeconds: 60,
    workers: 'auto',
    progressPct: 100,
    phases: [
      { phase: 'compile', seconds: 2.2 },
      { phase: 'capture', seconds: 483.9 },
    ],
    totalSeconds: 575.4,
    hardware: { cpus: 2, memBytes: 4e9, cpuQuota: null, memLimitBytes: null, gpu: 'software' },
    error: null,
    createdAt: '2026-12-07T11:00:00.000Z',
    startedAt: '2026-12-07T11:00:01.000Z',
    finishedAt: '2026-12-07T11:09:36.000Z',
    ...overrides,
  };
}

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
});

describe('RenderBenchmarkView', () => {
  it('says the worker is unreachable and offers no start button', async () => {
    server.use(http.get(BASE, () => HttpResponse.json({ workerAlive: false, jobs: [] })));
    renderWithProviders(<RenderBenchmarkView />);

    expect(await screen.findByText(/Render-Worker nicht erreichbar/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Benchmark starten' })).not.toBeInTheDocument();
  });

  it('starts a 60 s run with auto workers and shows its progress', async () => {
    let body: unknown = null;
    let started = false;
    server.use(
      http.get(BASE, () =>
        HttpResponse.json({
          workerAlive: true,
          jobs: started
            ? [
                job({
                  status: 'running',
                  progressPct: 42,
                  phases: [],
                  totalSeconds: null,
                  finishedAt: null,
                }),
              ]
            : [],
        })
      ),
      http.post(BASE, async ({ request }) => {
        body = await request.json();
        started = true;
        return HttpResponse.json({ id: ID });
      })
    );
    const { user } = renderWithProviders(<RenderBenchmarkView />);

    await user.selectOptions(await screen.findByLabelText('Länge'), '60');
    await user.selectOptions(screen.getByLabelText('Worker'), 'auto');
    await user.click(screen.getByRole('button', { name: 'Benchmark starten' }));

    await waitFor(() => expect(body).toEqual({ durationSeconds: 60, workers: 'auto' }));
    const bar = await screen.findByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '42');
  });

  it('shows phases, total time and hardware of a finished run', async () => {
    server.use(http.get(BASE, () => HttpResponse.json({ workerAlive: true, jobs: [job()] })));
    renderWithProviders(<RenderBenchmarkView />);

    const phases = await screen.findByRole('table', { name: 'Phasen des letzten Laufs' });
    const capture = within(phases).getByText('Aufnahme').closest('tr');
    expect(capture).toHaveTextContent('483,9 s');
    expect(screen.getAllByText(/575,4 s/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/2 CPUs/).length).toBeGreaterThan(0);
  });

  it('reports a run that is already going', async () => {
    server.use(
      http.get(BASE, () => HttpResponse.json({ workerAlive: true, jobs: [] })),
      http.post(BASE, () =>
        HttpResponse.json(
          { success: false, message: 'Es läuft bereits ein Benchmark.' },
          { status: 409 }
        )
      )
    );
    const { user } = renderWithProviders(<RenderBenchmarkView />);

    await user.click(await screen.findByRole('button', { name: 'Benchmark starten' }));
    expect(await screen.findByText('Es läuft bereits ein Benchmark.')).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    server.use(
      http.get(BASE, () =>
        HttpResponse.json({
          workerAlive: true,
          jobs: [
            job({ status: 'running', progressPct: 10, phases: [], totalSeconds: null }),
            job({ id: '7b0f5c3e-1d2a-4b8e-9c1f-2a3b4c5d6e7f' }),
          ],
        })
      )
    );
    const { container } = renderWithProviders(<RenderBenchmarkView />);
    await screen.findByRole('progressbar');
    expect(await axe(container)).toHaveNoViolations();
  });
});
