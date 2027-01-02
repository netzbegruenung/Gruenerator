import { afterEach, describe, expect, it, vi } from 'vitest';

import { brandFontFaceCss } from '../assets/styles/common/brandFonts';

import { loadFontFaces, parseFontFaces } from './fontFaces';

describe('parseFontFaces', () => {
  it('reads family, first source, weight and style of each face', () => {
    const css = `
      body { font-family: 'PT Sans'; }
      @font-face {
        font-family: 'PT Sans';
        src: url('/assets/fonts/PTSans-Bold-x.woff2') format('woff2'),
             url('/assets/fonts/PTSans-Bold-y.woff') format('woff');
        font-weight: bold;
        font-style: normal;
        font-display: swap;
        unicode-range: U+0000-00FF, U+20AC;
      }
      @font-face{font-family:Vollkorn;src:url(/assets/fonts/Vollkorn-BoldItalic.woff2) format("woff2");font-style:italic}
    `;
    expect(parseFontFaces(css)).toEqual([
      {
        family: 'PT Sans',
        url: '/assets/fonts/PTSans-Bold-x.woff2',
        weight: 'bold',
        style: 'normal',
        unicodeRange: 'U+0000-00FF, U+20AC',
      },
      {
        family: 'Vollkorn',
        url: '/assets/fonts/Vollkorn-BoldItalic.woff2',
        weight: 'normal',
        style: 'italic',
        unicodeRange: 'U+0-10FFFF',
      },
    ]);
  });

  it('carries every brand face with its API URL', () => {
    const faces = parseFontFaces(brandFontFaceCss((file) => `/api/fonts/${file}`));
    expect(faces.map((f) => f.family)).toContain('GrueneType');
    expect(faces.find((f) => f.family === 'GrueneType')?.url).toBe('/api/fonts/GrueneType.woff2');
  });
});

describe('loadFontFaces', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // claude.ai ignores the shell's <base href> (CSP base-uri 'self'): document.baseURI stays on the
  // sandbox host, which answers every font with 404 (measured 11.12.2026).
  it('fetches each face from the app origin, not from the document base', async () => {
    const fetched: string[] = [];
    const added: string[] = [];
    vi.stubGlobal('document', {
      baseURI: 'https://sandbox.claudemcpcontent.com/mcp_apps',
      fonts: { add: (face: { family: string }) => added.push(face.family) },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn((url: URL) => {
        fetched.push(url.href);
        return Promise.resolve(new Response(new ArrayBuffer(4)));
      })
    );
    vi.stubGlobal(
      'FontFace',
      class {
        constructor(readonly family: string) {}
        load() {
          return Promise.resolve(this);
        }
      }
    );

    await loadFontFaces(
      "@font-face{font-family:'GrueneType';src:url('/api/fonts/GrueneType.woff2')}",
      'https://gruenerator.eu'
    );

    expect(fetched).toEqual(['https://gruenerator.eu/api/fonts/GrueneType.woff2']);
    expect(added).toEqual(['GrueneType']);
  });
});
