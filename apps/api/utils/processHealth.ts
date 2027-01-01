/** The answer of `/health`, for the full API and for a process that only runs jobs. */
import http from 'node:http';

import { getPostgresInstance } from '../database/services/PostgresService.js';

import { checkRedisHealth } from './redis/client.js';

export interface ProcessHealth {
  status: 200 | 503;
  body: Record<string, unknown>;
}

export async function readProcessHealth(): Promise<ProcessHealth> {
  const [redis, postgres] = await Promise.all([
    checkRedisHealth(),
    getPostgresInstance().checkHealth(),
  ]);
  const healthy = redis.connected && postgres.connected;

  return {
    status: healthy ? 200 : 503,
    body: {
      status: healthy ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      worker: process.pid,
      uptime: process.uptime(),
      services: { redis, postgres },
    },
  };
}

/** `GET /health` and nothing else: with `PROCESS_ROLE=jobs` no other route may exist. */
export function createHealthServer(
  readHealth: () => Promise<ProcessHealth> = readProcessHealth
): http.Server {
  const send = (res: http.ServerResponse, status: number, body: Record<string, unknown>) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  };

  return http.createServer((req, res) => {
    if (req.method !== 'GET' || req.url !== '/health') {
      send(res, 404, { error: 'Not found' });
      return;
    }
    readHealth().then(
      ({ status, body }) => send(res, status, body),
      () => send(res, 503, { status: 'degraded' })
    );
  });
}
