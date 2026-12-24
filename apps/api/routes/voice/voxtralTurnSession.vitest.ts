/**
 * The realtime channel in its two raw-socket modes, driven through the real
 * upgrade handler against a local stand-in for Voxtral.
 */

import { once } from 'node:events';
import http from 'node:http';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';

import type { AddressInfo } from 'node:net';

const upstreamUrl = vi.hoisted(() => ({ value: '' }));
const recordOperation = vi.hoisted(() => vi.fn());
/** One person per test: a connection of the test before may still book its usage. */
const person = vi.hoisted(() => ({ number: 0 }));

vi.mock('ws', async (importOriginal) => {
  const actual = await importOriginal<typeof import('ws')>();
  class RedirectedWebSocket extends actual.WebSocket {
    constructor(address: string, options?: import('ws').ClientOptions) {
      super(address.startsWith('wss://') ? upstreamUrl.value : address, options);
    }
  }
  return { ...actual, WebSocket: RedirectedWebSocket };
});
vi.mock('../../config/env.js', () => ({
  env: { MISTRAL_API_KEY: 'key', MISTRAL_REGION: 'eu', NODE_ENV: 'test' },
}));
vi.mock('../../middleware/resolveUpgradeAuth.js', () => ({
  resolveUpgradeAuth: () => Promise.resolve({ ok: true, userId: `user-${person.number}` }),
  denyUpgrade: vi.fn(),
}));
vi.mock('../../services/localization/localeCache.js', () => ({
  getUserLocale: vi.fn().mockResolvedValue('de-AT'),
}));
vi.mock('../../services/transcription/transcriptionBias.js', () => ({
  buildVoiceContextBias: (locale: string) => [`bias-${locale}`],
}));
vi.mock('../../services/usage/UsageTrackingService.js', () => ({ recordOperation }));
vi.mock('./fluidSession.js', () => ({ handleFluidSession: vi.fn() }));

const { attachRealtimeWebSocket } = await import('./realtimeHandler.js');

type Message = Record<string, unknown> & { type: string };

/** Records what Voxtral would receive; each test decides when it answers. */
class FakeVoxtral {
  received: Message[] = [];
  socket: WebSocket | null = null;
  server = new WebSocketServer({ port: 0, host: '127.0.0.1' });

  constructor() {
    this.server.on('connection', (socket) => {
      this.socket = socket;
      socket.on('message', (raw) => this.received.push(JSON.parse(raw.toString()) as Message));
      this.send({ type: 'session.created' });
    });
  }

  send(message: Message): void {
    this.socket?.send(JSON.stringify(message));
  }

  types(): string[] {
    return this.received.map((message) => message.type);
  }

  audio(): number[] {
    return this.received
      .filter((message) => message.type === 'input_audio.append')
      .map((message) => Buffer.from(message.audio as string, 'base64').readUInt16LE(0));
  }

  session(): Record<string, unknown> {
    const update = this.received.find((message) => message.type === 'session.update');
    return update?.session as Record<string, unknown>;
  }
}

const api = http.createServer();
let voxtral: FakeVoxtral;
let client: WebSocket;
let messages: Message[];

const chunk = (n: number): Buffer => {
  const buffer = Buffer.alloc(2);
  buffer.writeUInt16LE(n);
  return buffer;
};

async function connect(query: string): Promise<void> {
  const { port } = api.address() as AddressInfo;
  messages = [];
  client = new WebSocket(`ws://127.0.0.1:${port}/api/voice/realtime?${query}`);
  client.on('message', (raw) => messages.push(JSON.parse(raw.toString()) as Message));
  await once(client, 'open');
  await vi.waitFor(() => expect(voxtral.types()).toContain('session.update'));
}

const booked = (): unknown[] =>
  recordOperation.mock.calls
    .map(([operation]) => operation as { userId: string; feature: string })
    .filter(({ userId }) => userId === `user-${person.number}`)
    .map(({ feature }) => feature);

const ready = async (): Promise<void> => {
  voxtral.send({ type: 'session.updated' });
  await vi.waitFor(() => expect(messages).toContainEqual({ type: 'session.ready' }));
};

beforeAll(async () => {
  attachRealtimeWebSocket(api);
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
});

afterAll(() => {
  api.close();
});

beforeEach(async () => {
  person.number++;
  voxtral = new FakeVoxtral();
  await once(voxtral.server, 'listening');
  upstreamUrl.value = `ws://127.0.0.1:${(voxtral.server.address() as AddressInfo).port}`;
});

afterEach(() => {
  client.terminate();
  for (const socket of voxtral.server.clients) socket.terminate();
  voxtral.server.close();
});

describe('meeting mode', () => {
  it('sends language de and no turn_detection', async () => {
    await connect('mode=meeting');
    expect(voxtral.session()).toEqual({
      audio_format: { encoding: 'pcm_s16le', sample_rate: 16000 },
      language: 'de',
      context_bias: ['bias-de-AT'],
    });
  });

  it('answers stop with done and closes', async () => {
    await connect('mode=meeting');
    await ready();
    const closed = once(client, 'close');

    client.send(chunk(1));
    client.send(JSON.stringify({ type: 'stop' }));
    await vi.waitFor(() =>
      expect(voxtral.types().slice(-3)).toEqual([
        'input_audio.append',
        'input_audio.flush',
        'input_audio.end',
      ])
    );
    expect(messages).not.toContainEqual({ type: 'done' });

    voxtral.send({ type: 'transcription.text.delta', text: ' Ende.' });
    voxtral.send({ type: 'transcription.done' });
    await closed;
    expect(messages.slice(-2)).toEqual([{ type: 'text.delta', text: ' Ende.' }, { type: 'done' }]);
    expect(messages.filter((message) => message.type === 'done')).toHaveLength(1);
  });

  it('keeps a stop that arrives before the session is ready', async () => {
    await connect('mode=meeting');
    client.send(chunk(7));
    client.send(JSON.stringify({ type: 'stop' }));
    client.ping();
    await once(client, 'pong');
    expect(voxtral.types()).toEqual(['session.update']);

    await ready();
    await vi.waitFor(() =>
      expect(voxtral.types()).toEqual([
        'session.update',
        'input_audio.append',
        'input_audio.flush',
        'input_audio.end',
      ])
    );
  });

  it('forwards every chunk once and in order', async () => {
    await connect('mode=meeting');
    for (let n = 0; n < 10; n++) client.send(chunk(n));
    client.ping();
    await once(client, 'pong');
    expect(voxtral.audio()).toEqual([]);

    await ready();
    for (let n = 10; n < 50; n++) client.send(chunk(n));
    await vi.waitFor(() => expect(voxtral.audio()).toHaveLength(50));
    expect(voxtral.audio()).toEqual(Array.from({ length: 50 }, (_, n) => n));
  });

  it('books the usage as transkription', async () => {
    await connect('mode=meeting');
    await ready();
    client.send(chunk(1));
    await vi.waitFor(() => expect(voxtral.audio()).toHaveLength(1));
    client.close();
    await vi.waitFor(() => expect(booked()).toEqual(['transkription']));
  });
});

describe('voice chat turns', () => {
  it('keeps turn detection, the open socket and the chat usage', async () => {
    await connect('turns=server');
    expect(voxtral.session()).toHaveProperty('turn_detection', {});
    await ready();

    client.send(chunk(1));
    voxtral.send({ type: 'turn.end' });
    await vi.waitFor(() => expect(messages).toContainEqual({ type: 'done' }));
    expect(client.readyState).toBe(WebSocket.OPEN);

    client.send(JSON.stringify({ type: 'stop' }));
    await vi.waitFor(() => expect(voxtral.types().at(-1)).toBe('input_audio.end'));
    expect(voxtral.types()).not.toContain('input_audio.flush');

    client.close();
    await vi.waitFor(() => expect(booked()).toEqual(['chat']));
  });
});
