import { type AddressInfo } from 'node:net';

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../database/services/PostgresService.js', () => ({ getPostgresInstance: vi.fn() }));
vi.mock('./redis/client.js', () => ({ checkRedisHealth: vi.fn() }));

import { createHealthServer, type ProcessHealth } from './processHealth.js';

describe('createHealthServer', () => {
  let server: ReturnType<typeof createHealthServer> | null = null;

  afterEach(() => {
    server?.close();
    server = null;
  });

  async function call(
    path: string,
    readHealth: () => Promise<ProcessHealth>,
    method = 'GET'
  ): Promise<{ status: number; body: unknown }> {
    server = createHealthServer(readHealth);
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method });
    return { status: res.status, body: await res.json() };
  }

  const healthy = async (): Promise<ProcessHealth> => ({
    status: 200,
    body: { status: 'healthy' },
  });

  it('answers /health with the state of the process', async () => {
    expect(await call('/health', healthy)).toEqual({ status: 200, body: { status: 'healthy' } });
  });

  it('reports 503 when a dependency is down or the check itself fails', async () => {
    const degraded = async (): Promise<ProcessHealth> => ({
      status: 503,
      body: { status: 'degraded' },
    });
    expect((await call('/health', degraded)).status).toBe(503);
    server?.close();
    expect((await call('/health', () => Promise.reject(new Error('boom')))).status).toBe(503);
  });

  it.each([
    ['GET', '/'],
    ['GET', '/api/health'],
    ['GET', '/api/auth/admin/users'],
    ['POST', '/health'],
  ])('has no other route: %s %s', async (method, path) => {
    expect((await call(path, healthy, method)).status).toBe(404);
  });
});
