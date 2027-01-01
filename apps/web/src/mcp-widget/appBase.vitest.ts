import { afterEach, describe, expect, it, vi } from 'vitest';

import { installAppBase, toAppUrl } from './appBase';

const SANDBOX = 'https://abc.claudemcpcontent.com';
const APP = 'https://gruenerator.eu';

describe('toAppUrl', () => {
  it('puts root-relative paths on the app origin', () => {
    expect(toAppUrl('/emoji/emoji_u1f33f.svg', SANDBOX, APP)).toBe(`${APP}/emoji/emoji_u1f33f.svg`);
  });

  it('moves URLs already resolved against the sandbox document to the app origin', () => {
    expect(toAppUrl(`${SANDBOX}/illustrations/a.svg?x=1`, SANDBOX, APP)).toBe(
      `${APP}/illustrations/a.svg?x=1`
    );
  });

  it('leaves other origins, protocol-relative, data: and blob: URLs alone', () => {
    for (const url of [
      'https://images.unsplash.com/photo-1',
      '//cdn.example.org/x.png',
      'data:image/png;base64,AAAA',
      `blob:${SANDBOX}/1234`,
    ]) {
      expect(toAppUrl(url, SANDBOX, APP)).toBe(url);
    }
  });
});

describe('installAppBase', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  class FakeImage {
    #src = '';
    get src() {
      return this.#src;
    }
    set src(value: string) {
      this.#src = value;
    }
  }

  function stubSandbox(origin: string) {
    const fetched: string[] = [];
    vi.stubGlobal('location', { origin });
    vi.stubGlobal('HTMLImageElement', FakeImage);
    vi.stubGlobal(
      'fetch',
      vi.fn((input: string) => {
        fetched.push(input);
        return Promise.resolve(new Response(''));
      })
    );
    return fetched;
  }

  // claude.ai ignores the shell's <base href> (CSP base-uri 'self'), so these
  // went to the sandbox host and came back 404 (measured 11.12.2026).
  it('sends fetches and image sources to the app origin', async () => {
    const fetched = stubSandbox(SANDBOX);
    installAppBase(APP);

    await fetch('/illustrations/gophers/gopher-character-1.svg');
    await fetch(new URL('/api/fonts/GrueneType.woff2', SANDBOX));
    const image = new FakeImage();
    image.src = '/emoji/emoji_u1f33f.svg';

    expect(fetched).toEqual([
      `${APP}/illustrations/gophers/gopher-character-1.svg`,
      `${APP}/api/fonts/GrueneType.woff2`,
    ]);
    expect(image.src).toBe(`${APP}/emoji/emoji_u1f33f.svg`);
  });

  it('changes nothing when the document already runs on the app origin', () => {
    stubSandbox(APP);
    const nativeFetch = globalThis.fetch;
    installAppBase(APP);
    expect(globalThis.fetch).toBe(nativeFetch);
  });
});
