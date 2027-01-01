import path, { dirname } from 'path';
import { fileURLToPath } from 'url';

import { brandFontPath } from '../../fonts/brandFonts.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export const FONT_PATH: string = brandFontPath('GrueneTypeNeue-Regular.ttf');
export const PTSANS_REGULAR_PATH: string = path.resolve(
  __dirname,
  '../../../public/fonts/PTSans-Regular.ttf'
);
export const PTSANS_BOLD_PATH: string = path.resolve(
  __dirname,
  '../../../public/fonts/PTSans-Bold.ttf'
);
export const PTSANS_ITALIC_PATH: string = path.resolve(
  __dirname,
  '../../../public/fonts/PTSans-Italic.ttf'
);

// Österreich (de-AT) fonts — Gotham Narrow + Vollkorn (CI 2026)
export const GOTHAM_ULTRA_PATH: string = brandFontPath('GothamNarrow-Ultra.ttf');
export const GOTHAM_BOOK_PATH: string = brandFontPath('GothamNarrow-Book.otf');
export const GOTHAM_BOLD_PATH: string = brandFontPath('GothamNarrow-Bold.otf');
export const VOLLKORN_ITALIC_PATH: string = path.resolve(
  __dirname,
  '../../../public/fonts/Vollkorn-BoldItalic.ttf'
);

export const SUNFLOWER_PATH: string = path.resolve(__dirname, '../../../public/Sonnenblume.png');
