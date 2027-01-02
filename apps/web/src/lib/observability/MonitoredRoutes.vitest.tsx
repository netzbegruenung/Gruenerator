import { getClient } from '@sentry/react';
import { act, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { useEffect } from 'react';
import { MemoryRouter, Route, useNavigate } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';

// The real SDK on purpose: what is at stake is how it reads our routes when it
// arrives after they have rendered.
import { Routes } from './MonitoredRoutes';
import { initMonitoring } from './monitoringClient';

import { server } from '@/test/msw-server';

const late = vi.hoisted(() => {
  let arrive: (client: unknown) => void = () => {};
  const ready = new Promise<unknown>((resolve) => {
    arrive = resolve;
  });
  return { ready, arrive: (client: unknown) => arrive(client) };
});
vi.mock('./monitoring', () => ({ monitoringReady: late.ready }));

afterEach(async () => {
  vi.restoreAllMocks();
  await getClient()?.close(0);
});

it('names transactions by route template once the SDK is there, without remounting the page', async () => {
  server.use(http.post('https://example.invalid/*', () => HttpResponse.json({})));
  // Record every transaction instead of every tenth.
  vi.spyOn(Math, 'random').mockReturnValue(0.001);
  const mounted = vi.fn();
  let navigate: ReturnType<typeof useNavigate> = () => {};
  function Page() {
    navigate = useNavigate();
    useEffect(() => {
      mounted();
    }, []);
    return <input aria-label="Entwurf" />;
  }

  render(
    <MemoryRouter initialEntries={['/notebook/geheimer-name-abc123']}>
      <Routes>
        <Route path="/notebook/:slug" element={<Page />} />
        <Route path="/board/:id" element={<p>Board</p>} />
      </Routes>
    </MemoryRouter>
  );
  const input = screen.getByLabelText<HTMLInputElement>('Entwurf');
  input.value = 'getippt';

  const sent: unknown[] = [];
  await act(async () => {
    initMonitoring('https://key@example.invalid/1');
    getClient()?.on('beforeSendEvent', (event) => {
      sent.push([event.contexts?.trace?.op, event.transaction]);
    });
    late.arrive(await import('./monitoringClient'));
    await late.ready;
  });

  expect(screen.getByLabelText('Entwurf')).toBe(input);
  expect(input.value).toBe('getippt');
  expect(mounted).toHaveBeenCalledOnce();

  await act(async () => {
    await navigate('/board/42');
  });

  expect(screen.getByText('Board')).toBeInTheDocument();
  await vi.waitFor(
    () =>
      expect(sent).toEqual([
        ['pageload', '/notebook/:slug'],
        ['navigation', '/board/:id'],
      ]),
    { timeout: 4000 }
  );
});
