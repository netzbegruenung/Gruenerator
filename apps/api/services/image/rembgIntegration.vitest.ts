import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../config/env.js', () => ({ env: { NODE_ENV: 'test', REMBG_URL: undefined } }));

import { removeBackgroundWithRembg, resolveRembgUrl } from './rembgIntegration.js';

describe('resolveRembgUrl', () => {
  it('uses the local stand-in in development when unset', () => {
    expect(resolveRembgUrl(undefined, 'development')).toBe('http://127.0.0.1:7070');
  });

  it('keeps the sidecar default outside development', () => {
    expect(resolveRembgUrl(undefined, 'production')).toBe('http://rembg:7000');
    expect(resolveRembgUrl(undefined, 'test')).toBe('http://rembg:7000');
  });

  it('prefers an explicit REMBG_URL', () => {
    expect(resolveRembgUrl('http://x:1', 'development')).toBe('http://x:1');
  });
});

describe('removeBackgroundWithRembg', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('names the model instead of taking the server default', async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response('png'));
    vi.stubGlobal('fetch', fetchMock);

    await removeBackgroundWithRembg(Buffer.from('jpg'));

    const body = fetchMock.mock.calls[0][1].body as FormData;
    expect(body.get('model')).toBe('isnet-general-use');
  });

  const photo = (width: number, height: number) =>
    sharp({ create: { width, height, channels: 3, background: '#46962b' } })
      .jpeg()
      .toBuffer();

  async function sentImage(image: Buffer) {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response('png'));
    vi.stubGlobal('fetch', fetchMock);
    await removeBackgroundWithRembg(image);
    const file = (fetchMock.mock.calls[0][1].body as FormData).get('file') as Blob;
    return Buffer.from(await file.arrayBuffer());
  }

  it('shrinks a photo that is larger than A4 at 300 dpi', async () => {
    const { width, height, format } = await sharp(
      await sentImage(await photo(6000, 4000))
    ).metadata();
    expect({ width, height, format }).toEqual({ width: 3508, height: 2339, format: 'jpeg' });
  });

  it('sends smaller and unreadable images unchanged', async () => {
    const small = await photo(1080, 1350);
    expect(await sentImage(small)).toEqual(small);
    expect(await sentImage(Buffer.from('no image'))).toEqual(Buffer.from('no image'));
  });

  it('sends one image at a time and goes on after a failure', async () => {
    let running = 0;
    let peak = 0;
    let calls = 0;
    vi.stubGlobal('fetch', async () => {
      peak = Math.max(peak, ++running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      if (++calls === 1) throw new Error('down');
      return new Response('png');
    });

    const results = await Promise.allSettled(
      ['a', 'b', 'c'].map((image) => removeBackgroundWithRembg(Buffer.from(image)))
    );

    expect(results.map((r) => r.status)).toEqual(['rejected', 'fulfilled', 'fulfilled']);
    expect(peak).toBe(1);
  });
});
