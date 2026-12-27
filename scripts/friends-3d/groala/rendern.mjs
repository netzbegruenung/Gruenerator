#!/usr/bin/env node
/**
 * Renders Groala, the 3D koala (see README.md).
 *
 *   node rendern.mjs bild  <steht|winkt|freut> [width]
 *   node rendern.mjs video <ruhe|winkt|freut|doest> [width]
 *
 * Output goes to `ausgabe/`. An aborted video continues where it stopped.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'ausgabe');
const FPS = 30;
const VIDEO_SAMPLES = Number(process.env.SAMPLES) || 24;

const requireHere = createRequire(import.meta.url);
const requireWeb = createRequire(join(HERE, '../../../apps/web/package.json'));
const { build } = requireHere('esbuild');
const { chromium } = requireWeb('@playwright/test');
const sharp = requireWeb('sharp');

const PARTS = {
  bild: ['kopf-def', 'buehne', 'zahnrad', 'cap-def', 'stab', 'euka', 'figur-def'],
  video: [
    'kopf-def',
    'buehne-film',
    'zahnrad',
    'cap-def',
    'druck-def',
    'stab',
    'euka-film',
    'figur-def-film',
    'spiel-def',
  ],
};
const NAMES = { bild: ['steht', 'winkt', 'freut'], video: ['ruhe', 'winkt', 'freut', 'doest'] };

const [mode, name, widthArg] = process.argv.slice(2);
if (!NAMES[mode]?.includes(name)) {
  console.error(`Usage: node rendern.mjs bild <${NAMES.bild.join('|')}> [width]`);
  console.error(`       node rendern.mjs video <${NAMES.video.join('|')}> [width]`);
  process.exit(1);
}
const width = Number(widthArg) || (mode === 'bild' ? 1620 : 1080);
const height = Math.round(width / 0.9 / 2) * 2;

async function bundle() {
  const source = PARTS[mode]
    .map((part) => readFileSync(join(HERE, 'teile', `${part}.txt`), 'utf8'))
    .join('\n');
  // Fewer hair segments per strand keep the video renderable.
  const contents = mode === 'video' ? source.replace('const S=7,', 'const S=4,') : source;
  const result = await build({
    stdin: { contents: `window.AUGE='glas';window.STAB=2;\n${contents}`, resolveDir: HERE },
    bundle: true,
    minify: true,
    write: false,
    logLevel: 'error',
  });
  return result.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
}

/** A GPU under memory pressure returns an empty canvas instead of an error. */
async function decode(dataUrl) {
  const png = Buffer.from(dataUrl.split(',')[1], 'base64');
  const { channels } = await sharp(png).stats();
  if (channels[0].stdev < 5) throw new Error('Empty image: is another GPU job running?');
  return png;
}

async function renderImage(page) {
  const url = await page.evaluate(
    ([w, h, pose]) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
      return window.stilShot(canvas, 'flaum', pose);
    },
    [width, height, name]
  );
  const file = join(OUT, `groala-${name}.png`);
  writeFileSync(file, await decode(url));
  return file;
}

async function renderVideo(page) {
  const seconds = await page.evaluate(
    async ([w, h, act]) => {
      await window.film(w, h);
      return window.setAkt(act);
    },
    [width, height, name]
  );
  const frames = join(OUT, `${name}-${width}`);
  mkdirSync(frames, { recursive: true });
  const count = Math.round(seconds * FPS);
  for (let i = 0; i < count; i++) {
    const file = join(frames, `${String(i).padStart(3, '0')}.png`);
    if (existsSync(file)) continue;
    const url = await page.evaluate(
      ([t, samples, blur]) => window.bild(t, samples, blur),
      [i / FPS, VIDEO_SAMPLES, 0.5 / FPS]
    );
    writeFileSync(`${file}.tmp`, await decode(url));
    renameSync(`${file}.tmp`, file);
    if (i % FPS === 0) console.log(`${name}: ${i}/${count}`);
  }
  const file = join(OUT, `groala-${name}.mp4`);
  const encode = '-c:v libx264 -crf 15 -preset slow -pix_fmt yuv420p -movflags +faststart';
  const input = ['-framerate', String(FPS), '-i', join(frames, '%03d.png')];
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...input, ...encode.split(' '), file]);
  return file;
}

mkdirSync(OUT, { recursive: true });
const script = await bundle();
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.error(error.message));
  await page.setContent(`<body></body><script>${script}</script>`);
  console.log(await (mode === 'bild' ? renderImage(page) : renderVideo(page)));
} finally {
  await browser.close();
}
