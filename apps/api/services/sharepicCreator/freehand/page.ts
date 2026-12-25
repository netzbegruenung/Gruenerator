/**
 * The document one free slide is drawn from: the sanitised markup inside our
 * frame. Fonts, palette, photos, logo and the AI label all come from here.
 */
import { readFile } from 'node:fs/promises';
import path, { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { GRUENE_AT, SHAREPIC_COLOR_HEX } from '@gruenerator/contracts/brand';
import sharp from 'sharp';

import { brandFontPath } from '../../fonts/brandFonts.js';

import { FREEHAND_WIDTH } from './brief.js';

import type { Sanitized } from './sanitize.js';

export type FreehandLocale = 'de-DE' | 'de-AT';

/** The colours a free slide may use; brand colours only. */
export const PALETTE: Record<FreehandLocale, Record<string, string>> = {
  'de-DE': {
    dunkeltanne: SHAREPIC_COLOR_HEX.dunkeltanne,
    tanne: SHAREPIC_COLOR_HEX.tanne,
    klee: '#008939',
    grasgruen: SHAREPIC_COLOR_HEX.grasgruen,
    lime: '#BEFF60',
    mint: SHAREPIC_COLOR_HEX.mint,
    creme: SHAREPIC_COLOR_HEX.creme,
    hellgrau: SHAREPIC_COLOR_HEX.hellgrau,
    himmel: '#0BA1DD',
    sonne: '#FFF17A',
    weiss: '#FFFFFF',
  },
  'de-AT': {
    dunkelgruen: GRUENE_AT.colors.primary,
    tiefgruen: '#0B6620',
    hellgruen: GRUENE_AT.colors.secondary,
    gelb: '#FCEC00',
    magenta: '#E4007C',
    weiss: '#FFFFFF',
  },
};

const PUBLIC_DIR = path.join(dirname(fileURLToPath(import.meta.url)), '../../../public');

const cache = new Map<string, Promise<string>>();
function dataUrl(file: string, mime: string): Promise<string> {
  let hit = cache.get(file);
  if (!hit) {
    hit = readFile(file).then((b) => `data:${mime};base64,${b.toString('base64')}`);
    // A missing file is retried: the content checkout may arrive later.
    hit.catch(() => cache.delete(file));
    cache.set(file, hit);
  }
  return hit;
}

const face = async (family: string, file: string, mime: string, weight = 'normal') =>
  `@font-face{font-family:'${family}';font-weight:${weight};src:url(${await dataUrl(file, mime)})}`;

const ptSans = (style: 'Regular' | 'Bold', weight: string) =>
  face('PT Sans', path.join(PUBLIC_DIR, `fonts/PTSans-${style}.ttf`), 'font/ttf', weight);

async function fontCss(locale: FreehandLocale): Promise<{ faces: string; vars: string }> {
  if (locale === 'de-AT') {
    const faces = await Promise.all([
      ptSans('Bold', '700'),
      face('GothamUltra', brandFontPath('GothamNarrow-Ultra.woff2'), 'font/woff2'),
      face('GothamBook', brandFontPath('GothamNarrow-Book.woff2'), 'font/woff2', '400'),
      face('GothamBook', brandFontPath('GothamNarrow-Bold.woff2'), 'font/woff2', '700'),
      face('VollkornBI', path.join(PUBLIC_DIR, 'fonts/Vollkorn-BlackItalic.ttf'), 'font/ttf'),
    ]);
    return {
      faces: faces.join(''),
      vars: `--headline:'GothamUltra';--text:'GothamBook';--akzent:'VollkornBI'`,
    };
  }
  const faces = await Promise.all([
    ptSans('Regular', '400'),
    ptSans('Bold', '700'),
    face('GrueneTypeNeue', brandFontPath('GrueneTypeNeue-Regular.woff2'), 'font/woff2'),
  ]);
  return {
    faces: faces.join(''),
    vars: `--headline:'GrueneTypeNeue';--text:'PT Sans';--akzent:'GrueneTypeNeue'`,
  };
}

export async function buildDocument(
  slide: Sanitized,
  locale: FreehandLocale,
  height: number,
  photos: Readonly<Record<string, Buffer>>
): Promise<string> {
  const { faces, vars } = await fontCss(locale);
  const palette = Object.entries(PALETTE[locale])
    .map(([name, hex]) => `--${name}:${hex}`)
    .join(';');
  const body = slide.html.replace(/src="(foto:\d)"/g, (_, ref: string) => {
    const photo = photos[ref];
    return `src="${photo ? `data:image/jpeg;base64,${photo.toString('base64')}` : 'data:,'}"`;
  });
  // The model's rules are nested under #slide; `contain` and `isolation` on the
  // frame around it keep fixed or high z-index elements away from the label.
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:"><style>${faces}
:root{${palette};${vars}}*{box-sizing:border-box;font-synthesis:none}html,body{margin:0}
:where(#slide h1){font-family:var(--headline);font-weight:normal}
:where(#slide){position:relative;width:${FREEHAND_WIDTH}px;height:${height}px;overflow:hidden;font-family:var(--text);background:#fff}
#slide{
${slide.css}
}</style></head>
<body><div style="position:relative;width:${FREEHAND_WIDTH}px;height:${height}px;overflow:hidden;contain:paint;isolation:isolate"><div id="slide">${body}</div></div>
<div style="position:absolute;left:11px;bottom:11px;padding:9px 16px;border-radius:8px;background:rgba(0,0,0,.72);color:#fff;font:700 27px/1 'PT Sans'">KI-Generiert</div></body></html>`;
}

const LOGO = {
  'de-DE': { hell: 'gruene-de-logo-weiss.png', dunkel: 'gruene-de-logo-schwarz.png', width: 190 },
  'de-AT': { hell: 'gruene-at-logo-weiss.png', dunkel: 'gruene-at-logo-gruen.png', width: 150 },
} as const;

export const luminance = (c: readonly number[]) => {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
export const contrastRatio = (a: number, b: number) =>
  (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/**
 * Puts the logo bottom left, in the version more of the ground there can carry.
 * `calm` is false when neither version reads on most of it.
 */
export async function addLogo(
  image: Buffer,
  locale: FreehandLocale,
  height: number
): Promise<{ image: Buffer; calm: boolean }> {
  const { hell, dunkel, width } = LOGO[locale];
  const region = { left: 70, top: height - 62 - 110, width, height: 110 };
  const { data } = await sharp(image)
    .extract(region)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let light = 0;
  let dark = 0;
  for (let o = 0; o < data.length; o += 12) {
    const l = luminance([data[o]!, data[o + 1]!, data[o + 2]!]);
    if (contrastRatio(1, l) >= 3) light++;
    if (contrastRatio(0.02, l) >= 3) dark++;
  }
  const logo = await sharp(path.join(PUBLIC_DIR, light >= dark ? hell : dunkel))
    .resize({ width })
    .toBuffer();
  const meta = await sharp(logo).metadata();
  return {
    image: await sharp(image)
      .composite([{ input: logo, left: 70, top: height - 62 - meta.height }])
      .png()
      .toBuffer(),
    calm: Math.max(light, dark) / (data.length / 12) >= 0.85,
  };
}
