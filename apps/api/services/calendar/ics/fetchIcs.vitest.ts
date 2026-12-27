import { beforeEach, describe, expect, it, vi } from 'vitest';

import { calendarAddress, fetchIcs, MAX_ICS_BYTES } from './fetchIcs.js';

const http = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock('undici', async (original) => ({
  ...(await original<object>()),
  fetch: http.fetch,
}));
vi.mock('dns', async (original) => ({
  ...(await original<object>()),
  lookup: (host: string, _options: unknown, done: (error: null, records: object[]) => void) =>
    done(null, [{ address: host === 'intern.example' ? '10.0.0.1' : '93.184.216.34', family: 4 }]),
}));

const SECRET = 'geheimes-token';
const link = `https://cal.example/${SECRET}.ics`;
const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });

/** A body without Content-Length that would never end on its own. */
function endless() {
  const state = { sent: 0, cancelled: false };
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      state.sent += 1 << 20;
      controller.enqueue(new Uint8Array(1 << 20));
    },
    cancel() {
      state.cancelled = true;
    },
  });
  return { state, response: new Response(body) };
}

const failure = async (url: string) =>
  fetchIcs(url).then(
    () => null,
    (error: Error) => error
  );

beforeEach(() => http.fetch.mockReset());

describe('fetchIcs', () => {
  it('reads webcal:// over https', async () => {
    http.fetch.mockResolvedValue(new Response('BEGIN:VCALENDAR'));
    expect(calendarAddress('webcal://cal.example/a.ics')).toBe('https://cal.example/a.ics');
    await expect(fetchIcs('webcal://cal.example/a.ics')).resolves.toBe('BEGIN:VCALENDAR');
    expect(http.fetch.mock.calls[0][0]).toBe('https://cal.example/a.ics');
  });

  it.each([
    ['http', `http://cal.example/${SECRET}`],
    ['a private address', `https://10.0.0.1/${SECRET}`],
    ['a private name', `https://intern.example/${SECRET}`],
    ['no address at all', SECRET],
  ])('refuses %s without fetching', async (_name, url) => {
    const error = await failure(url);
    expect(error?.message).toBeTruthy();
    expect(`${error?.message}${String(error?.cause)}`).not.toContain(SECRET);
    expect(http.fetch).not.toHaveBeenCalled();
  });

  it.each([`http://cal.example/${SECRET}`, `https://intern.example/${SECRET}`])(
    'refuses a redirect to %s',
    async (target) => {
      http.fetch.mockResolvedValue(redirect(target));
      expect((await failure(link))?.message).toBe('Diese Adresse ist nicht erlaubt');
      expect(http.fetch).toHaveBeenCalledTimes(1);
    }
  );

  it('stops at 5 MB of the stream', async () => {
    const { state, response } = endless();
    http.fetch.mockResolvedValue(response);
    expect((await failure(link))?.message).toBe('Der Kalender ist größer als 5 MB');
    expect(state.cancelled).toBe(true);
    expect(state.sent).toBeLessThan(MAX_ICS_BYTES + (3 << 20));
  });

  it('keeps the address out of every error', async () => {
    http.fetch.mockRejectedValue(new TypeError(`fetch failed for ${link}`));
    const error = await failure(link);
    expect(error?.message).toBe('Die Adresse ist nicht erreichbar');
    expect(error?.cause).toBeUndefined();
    http.fetch.mockResolvedValue(new Response('nein', { status: 404 }));
    expect((await failure(link))?.message).toBe('Die Adresse antwortet mit 404');
  });
});
