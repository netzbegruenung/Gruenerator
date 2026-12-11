import { describe, expect, it } from 'vitest';

import { brandFontFaceCss } from '../assets/styles/common/brandFonts';

import { parseFontFaces } from './fontFaces';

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
      }
      @font-face{font-family:Vollkorn;src:url(/assets/fonts/Vollkorn-BoldItalic.woff2) format("woff2");font-style:italic}
    `;
    expect(parseFontFaces(css)).toEqual([
      {
        family: 'PT Sans',
        url: '/assets/fonts/PTSans-Bold-x.woff2',
        weight: 'bold',
        style: 'normal',
      },
      {
        family: 'Vollkorn',
        url: '/assets/fonts/Vollkorn-BoldItalic.woff2',
        weight: 'normal',
        style: 'italic',
      },
    ]);
  });

  it('carries every brand face with its API URL', () => {
    const faces = parseFontFaces(brandFontFaceCss((file) => `/api/fonts/${file}`));
    expect(faces.map((f) => f.family)).toContain('GrueneType');
    expect(faces.find((f) => f.family === 'GrueneType')?.url).toBe('/api/fonts/GrueneType.woff2');
  });
});
