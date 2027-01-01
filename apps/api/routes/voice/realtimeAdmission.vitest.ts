/**
 * Dictation runs over an HTTP upgrade, past every Express middleware: product
 * gate, daily quota and rate limit. What a metered product needs is checked
 * against a real server and a real socket.
 */
import { EventEmitter } from 'node:events';
import { createServer, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';

import { getProduct, type ProductId } from '@gruenerator/shared/products';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';

vi.mock('../../middleware/resolveUpgradeAuth.js', () => ({
  resolveUpgradeAuth: () => Promise.resolve({ ok: true, userId: 'u1' }),
  denyUpgrade: vi.fn(),
}));
vi.mock('./fluidSession.js', () => ({ handleFluidSession: vi.fn() }));
vi.mock('../../services/usage/UsageTrackingService.js', () => ({ recordOperation: vi.fn() }));
vi.mock('./voxtralTurnSession.js', () => ({
  handleTurnSession: (ws: WebSocket) => ws.send(JSON.stringify({ type: 'session.ready' })),
}));

const { attachRealtimeWebSocket } = await import('./realtimeHandler.js');
const { limitSession, METERED_SESSION_MS } = await import('./realtimeAdmission.js');

let server: Server | null = null;

afterEach(async () => {
  vi.useRealTimers();
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = null;
});

async function serve(product: ProductId, incr: () => Promise<number>) {
  server = createServer();
  attachRealtimeWebSocket(server, {
    product: getProduct(product),
    quota: { redis: { incr, expire: async () => true }, limit: 50, now: () => new Date() },
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  /** The first server message, or the reason there was none. */
  return (path: string) =>
    new Promise<unknown>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
      ws.on('message', (raw: Buffer) => {
        resolve(JSON.parse(raw.toString()));
        ws.close();
      });
      ws.on('error', () => resolve('refused'));
      ws.on('close', () => resolve('closed'));
    });
}

const DICTATION = '/api/voice/realtime?turns=server';

describe('realtime voice in a metered product', () => {
  it('takes one slot per session and starts it', async () => {
    const incr = vi.fn(async () => 50);
    const open = await serve('greendesk', incr);
    expect(await open(DICTATION)).toEqual({ type: 'session.ready' });
    expect(incr).toHaveBeenCalledTimes(1);
  });

  it('says that the daily quota is used up instead of starting', async () => {
    const open = await serve('greendesk', async () => 51);
    expect(await open(DICTATION)).toMatchObject({ type: 'error', code: 'DAILY_LIMIT' });
  });

  it('starts nothing when the counter is down', async () => {
    const open = await serve('greendesk', () => Promise.reject(new Error('down')));
    expect(await open(DICTATION)).toMatchObject({ type: 'error' });
  });

  it('does not serve the voice agent path the product leaves out', async () => {
    const incr = vi.fn(async () => 1);
    const open = await serve('greendesk', incr);
    expect(await open('/api/voice/fluid')).toBe('refused');
    expect(incr).not.toHaveBeenCalled();
  });

  it('counts nothing for the Grünerator', async () => {
    const incr = vi.fn(async () => 999);
    const open = await serve('gruenerator', incr);
    expect(await open(DICTATION)).toEqual({ type: 'session.ready' });
    expect(incr).not.toHaveBeenCalled();
  });
});

describe('limitSession', () => {
  function fakeSocket() {
    return Object.assign(new EventEmitter(), { close: vi.fn(), terminate: vi.fn() });
  }

  it('ends a metered session after its time, and only there', () => {
    vi.useFakeTimers();
    const metered = fakeSocket();
    const free = fakeSocket();
    limitSession(metered as unknown as WebSocket, getProduct('greendesk'));
    limitSession(free as unknown as WebSocket, getProduct('gruenerator'));
    vi.advanceTimersByTime(METERED_SESSION_MS - 1);
    expect(metered.close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(metered.close).toHaveBeenCalledTimes(1);
    expect(free.close).not.toHaveBeenCalled();
  });

  it('ends a session that sends audio faster than anyone speaks', () => {
    vi.useFakeTimers();
    const ws = fakeSocket();
    limitSession(ws as unknown as WebSocket, getProduct('greendesk'));
    for (let i = 0; i < 11; i++) ws.emit('message', Buffer.alloc(1_000_000), true);
    expect(ws.terminate).not.toHaveBeenCalled();
    ws.emit('message', Buffer.alloc(1_000_000), true);
    expect(ws.terminate).toHaveBeenCalled();
  });
});
