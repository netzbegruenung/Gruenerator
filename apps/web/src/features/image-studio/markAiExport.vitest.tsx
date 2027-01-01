import { hasAiMarker, injectAiMarker, SHAREPIC_SOURCE_KEY } from '@gruenerator/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { markAiExport } from './markAiExport';

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const EXPORT = `data:image/png;base64,${PNG_BASE64}`;

const decode = (dataUrl: string) =>
  Uint8Array.from(atob(dataUrl.split(',')[1] ?? ''), (c) => c.charCodeAt(0));
const PLAIN = decode(EXPORT);
const PAINTED = injectAiMarker(PLAIN, 'trainedAlgorithmicMedia') as Uint8Array<ArrayBuffer>;

/** What the server has per share token; each test uses its own, answers are cached. */
const originals = new Map<string, Uint8Array<ArrayBuffer>>();
const requested: string[] = [];
const share = (token: string) => `/api/share/${token}/download`;

beforeEach(() => {
  requested.length = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url.startsWith('data:')) return Promise.resolve(new Response(decode(url)));
      requested.push(url);
      const original = originals.get(url);
      return Promise.resolve(
        original ? new Response(original) : new Response(null, { status: 404 })
      );
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('markAiExport', () => {
  it('marks a page that shows an AI image as composite, wherever the image sits', async () => {
    originals.set('/api/share/painted1/preview', PAINTED);
    const out = await markAiExport(EXPORT, {
      state: { additionalImages: [{ id: 'a', src: share('painted1') }] },
    });
    expect(hasAiMarker(decode(out))).toBe(true);
    expect(new TextDecoder().decode(decode(out))).toContain(
      'digitalsourcetype/compositeWithTrainedAlgorithmicMedia'
    );
  });

  it('leaves a page with only the own photo unmarked', async () => {
    originals.set('/api/share/photo1/preview', PLAIN);
    expect(await markAiExport(EXPORT, { state: { imageSrc: share('photo1') } })).toBe(EXPORT);
    expect(requested).toEqual(['/api/share/photo1/preview']);
  });

  it('asks nothing for a template without media library images', async () => {
    const state = { imageSrc: '/images/stock/wald.jpg', text: 'Hallo', items: [null, 1] };
    expect(await markAiExport(EXPORT, { state })).toBe(EXPORT);
    expect(requested).toEqual([]);
  });

  it('ignores an image only the stored spec still names', async () => {
    originals.set('/api/share/painted2/preview', PAINTED);
    const state = { [SHAREPIC_SOURCE_KEY]: { photo: share('painted2') } };
    expect(await markAiExport(EXPORT, { state })).toBe(EXPORT);
  });

  it('ignores the photo a colour background hides', async () => {
    originals.set('/api/share/painted3/preview', PAINTED);
    const state = { backgroundMode: 'color', currentImageSrc: share('painted3') };
    expect(await markAiExport(EXPORT, { state })).toBe(EXPORT);
    const shown = await markAiExport(EXPORT, { state: { ...state, backgroundMode: 'image' } });
    expect(hasAiMarker(decode(shown))).toBe(true);
  });

  it('exports unmarked when the original is not readable, and asks again next time', async () => {
    const state = { imageSrc: share('late1') };
    expect(await markAiExport(EXPORT, { state })).toBe(EXPORT);
    originals.set('/api/share/late1/preview', PAINTED);
    expect(hasAiMarker(decode(await markAiExport(EXPORT, { state })))).toBe(true);
  });
});
