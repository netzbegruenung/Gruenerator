import { beforeEach, describe, expect, it, vi } from 'vitest';

const SIZE = 12 * 1024 * 1024;
const FILE = { uri: 'file:///cache/a.m4a', name: 'Sitzung März.m4a', mimeType: 'audio/x-m4a' };

const fetchMock = vi.hoisted(() => vi.fn());
const handle = vi.hoisted(() => ({ offset: 0, close: vi.fn() }));
let size = SIZE;

vi.mock('expo/fetch', () => ({ fetch: fetchMock }));
vi.mock('expo-file-system', () => ({
  FileMode: { ReadOnly: 'r' },
  File: class {
    size = size;
    open = () => ({
      close: handle.close,
      set offset(value: number) {
        handle.offset = value;
      },
      readBytes: (length: number) =>
        Promise.resolve(new Uint8Array(Math.min(length, size - handle.offset))),
    });
  },
}));
vi.mock('@gruenerator/shared/api', () => ({
  getGlobalApiClient: () => ({ defaults: { baseURL: 'https://api.test/api' } }),
}));
vi.mock('./devAuth', () => ({ devBypassHeaders: () => ({}) }));
vi.mock('./storage', () => ({ secureStorage: { getToken: () => Promise.resolve('token') } }));

const { uploadAudio, CHUNK_BYTES } = await import('./audioUpload');

interface Sent {
  method: string;
  headers: Record<string, string>;
  body?: Uint8Array;
}

/** A TUS server in memory; `fail` may answer or drop a request instead. */
function serve(fail: (sent: Sent, count: number) => Response | 'drop' | 'lost' | null) {
  let stored = 0;
  let count = 0;
  const seen: Sent[] = [];
  fetchMock.mockImplementation((_url: string, sent: Sent) => {
    seen.push(sent);
    const failure = fail(sent, count++);
    if (failure === 'drop') return Promise.reject(new Error('offline'));
    if (failure && failure !== 'lost') return Promise.resolve(failure);
    if (sent.method === 'POST')
      return Promise.resolve(
        new Response(null, { status: 201, headers: { Location: '/api/subtitler/upload/up1' } })
      );
    if (sent.method === 'PATCH') {
      if (Number(sent.headers['Upload-Offset']) !== stored)
        return Promise.resolve(new Response(null, { status: 409 }));
      stored += sent.body?.length ?? 0;
      // Arrived, but the answer never made it back.
      if (failure === 'lost') return Promise.reject(new Error('offline'));
    }
    return Promise.resolve(
      new Response(null, { status: 200, headers: { 'Upload-Offset': String(stored) } })
    );
  });
  return { seen, stored: () => stored };
}

async function upload(signal = new AbortController().signal) {
  const progress: number[] = [];
  const result = uploadAudio(FILE, (percent) => progress.push(percent), signal).then(
    (id) => ({ id, error: null }),
    (error: Error) => ({ id: null, error: error.message })
  );
  await vi.runAllTimersAsync();
  return { ...(await result), progress };
}

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset();
  handle.close.mockClear();
  size = SIZE;
});

describe('uploadAudio', () => {
  it('sends the file in chunks and names it, umlauts included', async () => {
    const server = serve(() => null);
    expect(await upload()).toEqual({ id: 'up1', error: null, progress: [42, 83, 100] });
    expect(server.stored()).toBe(SIZE);
    expect(server.seen.map(({ method }) => method)).toEqual(['POST', 'PATCH', 'PATCH', 'PATCH']);
    expect(server.seen[1]?.body?.length).toBe(CHUNK_BYTES);

    const { headers } = server.seen[0]!;
    expect(headers).toMatchObject({
      'Upload-Length': String(SIZE),
      Authorization: 'Bearer token',
      'Tus-Resumable': '1.0.0',
    });
    const name = /filename ([^,]+)/.exec(headers['Upload-Metadata']!)![1]!;
    expect(Buffer.from(name, 'base64').toString('utf8')).toBe(FILE.name);
    expect(handle.close).toHaveBeenCalledOnce();
  });

  it('goes on where the server stopped after an interruption', async () => {
    const server = serve((_sent, count) => (count === 2 ? 'drop' : null));
    expect((await upload()).id).toBe('up1');
    expect(server.stored()).toBe(SIZE);
    expect(server.seen[3]?.method).toBe('HEAD');
  });

  it('does not send a chunk twice when only the answer was lost', async () => {
    const server = serve((_sent, count) => (count === 1 ? 'lost' : null));
    expect((await upload()).id).toBe('up1');
    expect(server.stored()).toBe(SIZE);
    expect(server.seen.filter(({ method }) => method === 'PATCH')).toHaveLength(3);
  });

  it('gives up without a connection and says so', async () => {
    const server = serve(({ method }) => (method === 'POST' ? null : 'drop'));
    expect((await upload()).error).toContain('Prüfe deine Internetverbindung');
    expect(server.seen.length).toBe(7);
    expect(handle.close).toHaveBeenCalledOnce();
  });

  it.each([
    [401, 'Anmeldung ist abgelaufen'],
    [413, 'zu groß'],
    [429, 'warte ein paar Minuten'],
  ])('does not try again after %i', async (status, text) => {
    const server = serve(() => new Response(null, { status }));
    expect((await upload()).error).toContain(text);
    expect(server.seen).toHaveLength(1);
  });

  it('refuses an empty file before asking the server', async () => {
    size = 0;
    expect((await upload()).error).toContain('leer');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('stops when it is aborted', async () => {
    const abort = new AbortController();
    const server = serve((_sent, count) => {
      if (count !== 1) return null;
      abort.abort();
      return 'drop';
    });
    expect((await upload(abort.signal)).id).toBeNull();
    expect(server.seen).toHaveLength(2);
  });
});
