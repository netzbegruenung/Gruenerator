import http from 'http';

import { getProduct } from '@gruenerator/shared/products';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';

import { attachRealtimeWebSocket } from './realtimeHandler.js';

import type { AddressInfo } from 'net';

const upstreamAddress = vi.hoisted(() => ({ url: '' }));

// The real SDK client, only pointed at a local server: the assertion is about
// what reaches the wire, and the SDK decides that.
vi.mock('@mistralai/mistralai/extra/realtime', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mistralai/mistralai/extra/realtime')>();
  return {
    ...actual,
    RealtimeTranscription: class extends actual.RealtimeTranscription {
      constructor() {
        super({ apiKey: 'test-key', serverURL: upstreamAddress.url });
      }
    },
  };
});
vi.mock('../../middleware/resolveUpgradeAuth.js', () => ({
  resolveUpgradeAuth: () => Promise.resolve({ ok: true, userId: 'user-1' }),
  denyUpgrade: vi.fn(),
}));
vi.mock('../../services/usage/UsageTrackingService.js', () => ({ recordOperation: vi.fn() }));
vi.mock('./fluidSession.js', () => ({ handleFluidSession: vi.fn() }));
vi.mock('./voxtralTurnSession.js', () => ({ handleTurnSession: vi.fn() }));

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

const listen = async (server: http.Server): Promise<number> => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as AddressInfo).port;
};

describe('realtime dictation session', () => {
  // Without a language Voxtral answered short or cut German audio in Chinese or
  // Arabic script (#6949).
  it('tells Voxtral the audio is German and leaves turn detection off', async () => {
    const upstreamHttp = http.createServer();
    const upstream = new WebSocketServer({ server: upstreamHttp });
    const firstMessage = new Promise<unknown>((resolve) => {
      upstream.on('connection', (socket) => {
        socket.once('message', (raw: Buffer) => resolve(JSON.parse(raw.toString())));
        socket.send(
          JSON.stringify({
            type: 'session.created',
            session: {
              request_id: 'req-1',
              model: 'voxtral',
              audio_format: { encoding: 'pcm_s16le', sample_rate: 16000 },
            },
          })
        );
      });
    });
    upstreamAddress.url = `http://127.0.0.1:${await listen(upstreamHttp)}`;

    const api = http.createServer();
    attachRealtimeWebSocket(api, {
      product: getProduct('gruenerator'),
      quota: {
        redis: { incr: async () => 1, expire: async () => true },
        limit: 50,
        now: () => new Date(),
      },
    });
    const client = new WebSocket(`ws://127.0.0.1:${await listen(api)}/api/voice/realtime`);
    cleanups.push(() => {
      client.terminate();
      for (const socket of upstream.clients) socket.terminate();
      upstreamHttp.close();
      api.close();
    });

    expect(await firstMessage).toEqual({
      type: 'session.update',
      session: {
        audio_format: { encoding: 'pcm_s16le', sample_rate: 16000 },
        language: 'de',
      },
    });
  });
});
