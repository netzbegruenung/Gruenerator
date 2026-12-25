import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as Platform from './platform';

vi.mock('./desktopAuth', () => ({ getDesktopToken: () => Promise.resolve('token') }));

const platform = vi.hoisted(() => ({ desktop: true }));
vi.mock('./platform', async (original) => ({
  ...(await original<typeof Platform>()),
  isDesktopApp: () => platform.desktop,
  resolveApiAssetUrl: (url: string) =>
    platform.desktop && url.startsWith('/') ? `https://api.example${url}` : url,
}));

import { installDesktopApiRequests } from './desktopApiRequests';

const PHOTO = '/api/image-picker/stock-image/wald.jpg?w=1200';
const proto = HTMLImageElement.prototype;
const nativeSrc = Object.getOwnPropertyDescriptor(proto, 'src')!;
const nativeFetch = globalThis.fetch;
const server = vi.fn<typeof fetch>();

beforeEach(() => {
  platform.desktop = true;
  server.mockReset().mockImplementation(() => Promise.resolve(new Response('photo')));
  globalThis.fetch = server;
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:photo-${++n}`);
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  Object.defineProperty(proto, 'src', nativeSrc);
  delete (proto as Partial<HTMLImageElement>).setAttribute;
  delete (proto as Partial<HTMLImageElement>).removeAttribute;
  globalThis.fetch = nativeFetch;
});

describe('installDesktopApiRequests', () => {
  it('loads an API picture with the token and hands it over as a blob', async () => {
    installDesktopApiRequests();
    const image = new Image();
    image.src = PHOTO;
    await vi.waitFor(() => expect(image.src).toBe('blob:photo-1'));

    const [url, init] = server.mock.calls[0]!;
    expect(url).toBe(`https://api.example${PHOTO}`);
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token');

    // The export reads the picture again after it has loaded.
    image.dispatchEvent(new Event('load'));
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });

  it('covers the attribute React sets, with one request for attribute plus property', async () => {
    installDesktopApiRequests();
    const image = new Image();
    image.setAttribute('src', PHOTO);
    image.src = PHOTO;
    await vi.waitFor(() => expect(image.src).toBe('blob:photo-1'));
    expect(server).toHaveBeenCalledTimes(1);
    image.setAttribute('alt', 'Wald');
    expect(image.alt).toBe('Wald');
  });

  it('keeps the newest picture when an older one arrives later', async () => {
    let finishOld: (r: Response) => void = () => undefined;
    server.mockImplementationOnce(() => new Promise((resolve) => (finishOld = resolve)));
    installDesktopApiRequests();
    const image = new Image();
    image.src = PHOTO;
    await vi.waitFor(() => expect(server).toHaveBeenCalledTimes(1));
    image.src = 'data:image/png;base64,AA';
    finishOld(new Response('old'));
    await vi.waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalled());
    expect(image.src).toBe('data:image/png;base64,AA');
  });

  it('stays empty when the source is removed while the picture loads', async () => {
    let finish: (r: Response) => void = () => undefined;
    server.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    installDesktopApiRequests();
    const image = new Image();
    image.src = PHOTO;
    await vi.waitFor(() => expect(server).toHaveBeenCalledTimes(1));
    image.removeAttribute('src');
    finish(new Response('late'));
    await vi.waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalled());
    expect(image.hasAttribute('src')).toBe(false);
  });

  it('sets the plain API URL when the request fails, so the element reports the error', async () => {
    server.mockImplementation(() => Promise.resolve(new Response(null, { status: 404 })));
    installDesktopApiRequests();
    const image = new Image();
    image.src = PHOTO;
    await vi.waitFor(() => expect(image.src).toBe(`https://api.example${PHOTO}`));
  });

  it('sends a relative API fetch to the API and leaves other URLs alone', async () => {
    installDesktopApiRequests();
    await fetch('/api/share/abc/preview');
    await fetch('/illustrations/baum.svg');
    expect(server.mock.calls.map(([url]) => url)).toEqual([
      'https://api.example/api/share/abc/preview',
      '/illustrations/baum.svg',
    ]);
  });

  it('changes nothing on the web', () => {
    platform.desktop = false;
    installDesktopApiRequests();
    expect(globalThis.fetch).toBe(server);
    expect(Object.getOwnPropertyDescriptor(proto, 'src')).toEqual(nativeSrc);
  });
});
