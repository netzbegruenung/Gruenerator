/**
 * In cluster mode the workers never got the shutdown message: the master had
 * closed the channel before it sent it, and killed them after ten seconds (#7134).
 */

import { EventEmitter } from 'node:events';
import http from 'node:http';
import { type AddressInfo } from 'node:net';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const workers = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('cluster', () => ({
  default: {
    get workers() {
      return workers.current;
    },
  },
}));

const { createMasterShutdownHandler, createWorkerShutdownHandler } = await import('./index.js');

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
let exit: ReturnType<typeof vi.fn>;

beforeEach(() => {
  exit = vi.fn();
  vi.spyOn(process, 'exit').mockImplementation(exit as never);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('master shutdown', () => {
  const fakeWorker = (calls: string[]) =>
    Object.assign(new EventEmitter(), {
      process: { pid: 1 },
      send: vi.fn((msg: { type: string }) => calls.push(msg.type)),
      disconnect: vi.fn(() => calls.push('disconnect')),
      kill: vi.fn((signal: string) => calls.push(signal)),
    });

  it('sends the message before it closes the channel and waits for the exit', async () => {
    const calls: string[] = [];
    const worker = fakeWorker(calls);
    workers.current = { 1: worker };

    const done = createMasterShutdownHandler({ logger }).shutdown('SIGTERM');
    expect(calls).toEqual(['shutdown', 'disconnect']);
    expect(exit).not.toHaveBeenCalled();

    worker.emit('exit');
    await done;
    expect(calls).not.toContain('SIGKILL');
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('kills a hanging worker before Docker kills the container', async () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    workers.current = { 1: fakeWorker(calls) };

    const done = createMasterShutdownHandler({ logger }).shutdown('SIGTERM');
    await vi.advanceTimersByTimeAsync(9_500);
    await done;
    expect(calls).toContain('SIGKILL');
  });
});

describe('worker shutdown', () => {
  /** A server with one request that has started its answer. */
  async function withOpenRequest() {
    let response!: http.ServerResponse;
    const server = http.createServer((_req, res) => {
      response = res;
      res.write('x');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const agent = new http.Agent({ keepAlive: true });
    const ended = new Promise<string>((resolve, reject) => {
      http
        .get({ port: (server.address() as AddressInfo).port, host: '127.0.0.1', agent }, (res) => {
          res.on('end', () => resolve('complete'));
          res.on('error', () => resolve('cut off'));
          res.resume();
        })
        .on('error', reject);
    });
    await vi.waitFor(() => expect(response).toBeDefined());
    return { server, ended, response };
  }

  it('lets a running request finish before it closes the resources, in their order', async () => {
    const { server, ended, response } = await withOpenRequest();
    const order: string[] = [];
    void ended.then((how) => order.push(how));
    const resource = (name: string) => ({
      shutdown: async () => {
        order.push(name);
      },
    });

    const startedAt = Date.now();
    const done = createWorkerShutdownHandler({
      resources: [resource('usage'), resource('redis')],
      server,
      logger,
    }).handleMessage({ type: 'shutdown' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(order).toEqual([]);

    response.end();
    await done;
    expect(order).toEqual(['complete', 'usage', 'redis']);
    // Not the 5 s keep-alive timeout of the now idle connection.
    expect(Date.now() - startedAt).toBeLessThan(3_000);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('cuts off a request that does not finish and still closes the resources', async () => {
    const { server, ended } = await withOpenRequest();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const close = vi.fn(async () => {});

    const done = createWorkerShutdownHandler({
      resources: [{ shutdown: close }],
      server,
      logger,
    }).shutdown('SIGTERM');
    await vi.advanceTimersByTimeAsync(5_900);
    expect(close).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    await done;
    expect(close).toHaveBeenCalledOnce();
    expect(await ended).toBe('cut off');
  });
});
