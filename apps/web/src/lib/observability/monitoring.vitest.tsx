import { getClient } from '@sentry/react';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as MonitoringClientModule from './monitoringClient';

import { server } from '@/test/msw-server';

const client = vi.hoisted(() => ({
  initMonitoring: vi.fn(),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  captureReactException: vi.fn(),
  withScope: vi.fn(),
}));
vi.mock('./monitoringClient', () => client);

/** `monitoring.ts` reads the build flags at load, so every test loads it anew. */
async function loadModule(dsn = 'https://key@example.invalid/1') {
  vi.resetModules();
  vi.stubEnv('VITE_SENTRY_DSN', dsn);
  vi.stubEnv('PROD', true);
  return import('./monitoring');
}

describe('monitoring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    await getClient()?.close(0);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('reports errors from before the SDK loaded as unhandled, once', async () => {
    server.use(http.post('https://example.invalid/*', () => HttpResponse.json({})));
    // The real SDK on purpose: how it listens for global errors is its own
    // business and has changed between versions.
    const actual = await vi.importActual<typeof MonitoringClientModule>('./monitoringClient');
    const reported: unknown[] = [];
    client.initMonitoring.mockImplementation((dsn: string) => {
      actual.initMonitoring(dsn);
      getClient()?.on('beforeSendEvent', (event) => {
        const exception = event.exception?.values?.[0];
        reported.push([exception?.value, exception?.mechanism]);
      });
    });
    client.captureException.mockImplementation(actual.captureException);
    const { watchEarlyErrors, monitoringReady } = await loadModule();
    watchEarlyErrors();

    const fail = (message: string) =>
      window.dispatchEvent(new ErrorEvent('error', { message, error: new Error(message) }));
    fail('boot failed');
    window.dispatchEvent(
      Object.assign(new Event('unhandledrejection'), { reason: new Error('boot rejected') })
    );
    await monitoringReady;
    fail('later');

    const mark = (type: string) =>
      expect.objectContaining({ handled: false, type }) as Record<string, unknown>;
    await vi.waitFor(() => expect(reported).toHaveLength(3));
    expect(reported).toEqual([
      ['boot failed', mark('auto.browser.global_handlers.onerror')],
      ['boot rejected', mark('auto.browser.global_handlers.onunhandledrejection')],
      ['later', mark('auto.browser.global_handlers.onerror')],
    ]);
  });

  it('delivers a report made before the SDK loaded', async () => {
    const { captureException, monitoringReady } = await loadModule();
    const error = new Error('early');

    captureException(error, { tags: { a: 'b' } });
    expect(client.captureException).not.toHaveBeenCalled();
    await monitoringReady;

    await vi.waitFor(() =>
      expect(client.captureException).toHaveBeenCalledExactlyOnceWith(error, { tags: { a: 'b' } })
    );
  });

  it('keeps the Mail-Eingang confirm token out of errors and transactions', async () => {
    const actual = await vi.importActual<typeof MonitoringClientModule>('./monitoringClient');

    actual.initMonitoring('https://key@example.invalid/1');

    const { beforeSend, beforeSendTransaction } = getClient()!.getOptions();
    const request = { url: 'https://example.org/mail-eingang?bestaetigen=geheim123' };
    const sent = [
      await beforeSend?.({ type: undefined, request }, {}),
      await beforeSendTransaction?.({ type: 'transaction', request }, {}),
    ];
    for (const event of sent) {
      expect(event?.request?.url).toBe('https://example.org/mail-eingang?bestaetigen=[token]');
    }
  });

  it('loads nothing without a DSN', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const { captureException, loadMonitoringLater, watchEarlyErrors } = await loadModule('');

    watchEarlyErrors();
    loadMonitoringLater();
    captureException(new Error('x'));
    window.dispatchEvent(new ErrorEvent('error', { message: 'x' }));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(client.initMonitoring).not.toHaveBeenCalled();
  });

  it('reports what the root boundary catches, with its component stack', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await loadModule();
    const { RootErrorBoundary } = await import('./RootErrorBoundary');
    const error = new Error('render failed');
    const Broken = () => {
      throw error;
    };

    render(
      <RootErrorBoundary fallback={(caught) => <p>{(caught as Error).message}</p>}>
        <Broken />
      </RootErrorBoundary>
    );

    expect(screen.getByText('render failed')).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(client.captureReactException).toHaveBeenCalledExactlyOnceWith(
        error,
        expect.objectContaining({
          componentStack: expect.stringContaining('RootErrorBoundary') as string,
        }),
        expect.anything()
      )
    );
  });
});
