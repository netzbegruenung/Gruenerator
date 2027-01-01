/**
 * Writes the canvas PDF fixtures that `verify-pdf-ua.mjs` checks with veraPDF.
 *
 * The canvas exports PDFs through `writePdf` from `@ggraphic/editor/export` (the tagged writer,
 * pinned in packages/canvas-editor/package.json). In the app the scenes come from a Konva stage in
 * a browser; here they are built by hand, so the job needs neither a browser nor a backend. What
 * is checked is the writer's output, not the recording of the stage.
 *
 * Fonts: public PT Sans cuts from packages/canvas-editor/fonts, NOT the brand fonts. The brand
 * fonts live in the private gruenerator-intern repo; a PDF with them embeds other font programs
 * (veraPDF checks those too), which this fixture set does not cover.
 *
 * Usage: tsx scripts/a11y/export-canvas-pdf-fixtures.ts <outDir>
 */
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';

import {
  emptyReport,
  resolveFontFiles,
  writePdf,
  type ExportScene,
  type FontFileSet,
  type FontSpec,
  type SceneItem,
  type SceneOp,
} from '@ggraphic/editor/export';

const outDir = process.argv[2] ?? '/tmp/canvas-pdf-fixtures';
const fontDir = new URL('../../packages/canvas-editor/fonts/', import.meta.url);

const REGULAR: FontSpec = { family: 'PT Sans', weight: 400, style: 'normal', size: 40 };
const BOLD: FontSpec = { ...REGULAR, weight: 700, size: 64 };

const IDENTITY = [1, 0, 0, 1, 0, 0] as const;
const base = (matrix: SceneOp['matrix'] = IDENTITY) => ({
  matrix,
  alpha: 1,
  clips: [],
  shadow: null,
});

const solid = (hex: string) => ({ type: 'solid' as const, hex, alpha: 1 });

function rect(x: number, y: number, w: number, h: number): SceneOp {
  return {
    ...base(),
    kind: 'path',
    mode: 'fill',
    commands: [
      { op: 'M', x, y },
      { op: 'L', x: x + w, y },
      { op: 'L', x: x + w, y: y + h },
      { op: 'L', x, y: y + h },
      { op: 'Z' },
    ],
    rule: 'nonzero',
    paint: solid('#005437'),
    stroke: null,
  };
}

function text(value: string, y: number, font: FontSpec = REGULAR): SceneOp {
  return {
    ...base(),
    kind: 'text',
    mode: 'fill',
    text: value,
    // One x per code point; a fixed advance is enough, the fixtures are about structure.
    xs: Array.from(value, (_char, index) => 80 + index * font.size * 0.55),
    y,
    font,
    paint: solid('#111111'),
    stroke: null,
  };
}

/** A solid-colour PNG, written by hand so the script needs no image library. */
function png(width: number, height: number, [r, g, b]: [number, number, number]): Uint8Array {
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(width).fill([r, g, b]).flat())]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ])
  );
}

const PHOTO = png(8, 8, [90, 140, 70]);

const photo = (): SceneOp => ({
  ...base(),
  kind: 'image',
  image: { kind: 'bitmap', mime: 'image/png', bytes: PHOTO, width: 8, height: 8 },
  sx: 0,
  sy: 0,
  sw: 8,
  sh: 8,
  dx: 80,
  dy: 400,
  dw: 400,
  dh: 300,
});

const item = (elementId: string, ops: SceneOp[], alt?: string): SceneItem => ({
  elementId,
  label: null,
  ...(alt ? { alt } : {}),
  ops,
});

/** Text drawn as pixels, as after a missing font: its words must come back as /ActualText. */
const rasterizedText = (): SceneOp => ({
  ...base(),
  kind: 'raster',
  png: PHOTO,
  x: 80,
  y: 760,
  width: 400,
  height: 60,
  reason: 'font-unavailable',
  source: null,
  text: ['Text ohne geladene Schrift'],
});

const page = (width: number, height: number, ...items: SceneItem[]): ExportScene => ({
  width,
  height,
  items,
  report: emptyReport(),
});

const sharepic = (): ExportScene =>
  page(
    1080,
    1350,
    item('bg', [rect(0, 0, 1080, 1350)]),
    item('headline', [text('Radwege für alle', 200, BOLD)]),
    item('body', [text('Sicher unterwegs in Musterstadt', 300)]),
    item('photo', [photo()], 'Zwei Menschen auf dem Rad in der Bahnhofstraße'),
    item('deco', [photo()]),
    item('ocr', [rasterizedText()])
  );

const slide = (title: string, body: string): ExportScene =>
  page(
    1920,
    1080,
    item('bg', [rect(0, 0, 1920, 1080)]),
    item('title', [text(title, 200, BOLD)]),
    item('body', [text(body, 360)])
  );

/** Print: the scene covers trim + bleed (A5 + 3 mm each side, 2 px to the mm). */
const printPage = (): ExportScene =>
  page(
    (148 + 6) * 2,
    (210 + 6) * 2,
    item('bg', [rect(0, 0, (148 + 6) * 2, (210 + 6) * 2)]),
    item('headline', [text('Einladung zum Bürger*innenabend', 140, { ...BOLD, size: 28 })])
  );

async function fontSet(file: string, face: FontSpec): Promise<[string, FontFileSet]> {
  const bytes = new Uint8Array(await readFile(new URL(file, fontDir)));
  const set = await resolveFontFiles(face, {
    brandFaces: [{ family: face.family, src: file }],
    fetchBytes: async () => bytes,
  });
  return [`${face.family}|${face.weight}|${face.style}`, set];
}

const fonts = new Map([
  await fontSet('PTSans-Regular.woff', REGULAR),
  await fontSet('PTSans-Bold.woff', BOLD),
]);

const common = {
  fonts,
  lang: 'de-DE',
  rasterize: async () => null,
  rasterPixelRatio: 1,
};

const cases: Array<[string, ExportScene[], Parameters<typeof writePdf>[1]]> = [
  ['sharepic', [sharepic()], { ...common, mode: 'digital', title: 'Radwege für alle' }],
  // Canary: without a title the writer omits the PDF/UA identification, so veraPDF MUST fail
  // this one. verify-pdf-ua.mjs checks that it does; a validator that passes it checks nothing.
  ['canary-ohne-titel', [sharepic()], { ...common, mode: 'digital' }],
  [
    'sharepic-mehrseitig',
    [sharepic(), slide('Zweite Seite', 'Mit Text')],
    { ...common, mode: 'digital', title: 'Mehrseitiges Sharepic' },
  ],
  [
    'folien',
    [slide('Maßnahmen 2026', 'Drei Schritte zum Radnetz'), slide('Kosten', '1,2 Mio. €')],
    { ...common, mode: 'slides', title: 'Radverkehr: Folien' },
  ],
  [
    'druck',
    [printPage()],
    {
      ...common,
      mode: 'print',
      print: { trimMm: { width: 148, height: 210 }, bleedMm: 3 },
      title: 'Einladung A5',
    },
  ],
];

await mkdir(outDir, { recursive: true });
for (const [name, pages, options] of cases) {
  // pdf-lib needs the scene's pixel size to equal the page in `slides` mode only via scaling, so
  // the fixtures pass their natural sizes and let the writer place them.
  const { bytes } = await writePdf(pages, options);
  await writeFile(path.join(outDir, `canvas-${name}.pdf`), bytes);
}
console.log(`Canvas-Fixtures in ${outDir}`);
