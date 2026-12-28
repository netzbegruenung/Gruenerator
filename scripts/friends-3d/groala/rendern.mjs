#!/usr/bin/env node
/**
 * Renders Groala, the 3D koala, and the scenes shared with Soli (see README.md).
 *
 *   node rendern.mjs bild  <steht|winkt|freut> [width]
 *   node rendern.mjs video <ruhe|winkt|freut|doest|cap> [width]
 *   node rendern.mjs szene <name|alle>
 *
 * Output goes to `ausgabe/`. An aborted video or scene continues where it stopped.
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

// Seconds per scene. Scenes are transparent frames, `film/film.html` puts them together.
const SCENES = {
  soli: { anflug: 2.5, gruss: 5.2, stellt: 5.6, stupst: 5.3, ende: 4.6 },
  groala: { kommt: 6.2, zeigt: 5.4, nickt: 5.3, jubel: 4.6 },
};
const SCENE_NAMES = Object.values(SCENES).flatMap(Object.keys);
const SCENE_SIZE = [2580, 1080];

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
PARTS.groala = PARTS.video.map((part) => (part === 'buehne-film' ? 'buehne-szene' : part));
PARTS.soli = ['soli-szene'];
const NAMES = {
  bild: ['steht', 'winkt', 'freut'],
  video: ['ruhe', 'winkt', 'freut', 'doest', 'cap'],
  szene: ['alle', ...SCENE_NAMES],
};

const [mode, name, widthArg] = process.argv.slice(2);
if (!NAMES[mode]?.includes(name)) {
  console.error(`Usage: node rendern.mjs bild <${NAMES.bild.join('|')}> [width]`);
  console.error(`       node rendern.mjs video <${NAMES.video.join('|')}> [width]`);
  console.error(`       node rendern.mjs szene <${NAMES.szene.join('|')}>`);
  process.exit(1);
}
const width = Number(widthArg) || (mode === 'bild' ? 1620 : 1080);
const height = Math.round(width / 0.9 / 2) * 2;

async function bundle(parts) {
  const source = PARTS[parts]
    .map((part) => readFileSync(join(HERE, 'teile', `${part}.txt`), 'utf8'))
    .join('\n');
  // Fewer hair segments per strand keep Groala renderable in moving pictures.
  const short = parts === 'video' || parts === 'groala';
  const contents = short ? source.replace('const S=7,', 'const S=4,') : source;
  const result = await build({
    stdin: {
      contents: `window.AUGE='glas';window.STAB=2;\n${contents}`,
      resolveDir: join(HERE, 'teile'),
    },
    loader: { '.txt': 'js' },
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

async function renderScene(page, scene, seconds) {
  await page.evaluate(
    async ([w, h, act]) => {
      // Groala's stage takes a size, Soli's stage takes a canvas.
      const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
      await (window.film.length > 1 ? window.film(w, h) : window.film(canvas));
      window.setAkt(act);
    },
    [...SCENE_SIZE, scene]
  );
  const frames = join(OUT, `szene-${scene}`);
  mkdirSync(frames, { recursive: true });
  const count = Math.round(seconds * FPS);
  for (let i = 0; i < count; i++) {
    const file = join(frames, `${String(i).padStart(3, '0')}.png`);
    if (existsSync(file)) continue;
    const url = await page.evaluate(
      ([t, samples, blur]) => window.bild(t, samples, blur, 'frei'),
      [i / FPS, VIDEO_SAMPLES, 0.5 / FPS]
    );
    const png = Buffer.from(url.split(',')[1], 'base64');
    // Figures may still be outside the frame at the start of a scene.
    const { channels } = await sharp(png).stats();
    if (channels[3].max < 9 && i / FPS > 0.6) {
      throw new Error('Empty image: is another GPU job running?');
    }
    writeFileSync(`${file}.tmp`, png);
    renameSync(`${file}.tmp`, file);
    if (i % FPS === 0) console.log(`${scene}: ${i}/${count}`);
  }
  return frames;
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal'] });
async function open(parts) {
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.error(error.message));
  await page.setContent(`<body></body><script>${await bundle(parts)}</script>`);
  return page;
}
try {
  if (mode === 'szene') {
    for (const [figure, scenes] of Object.entries(SCENES)) {
      for (const [scene, seconds] of Object.entries(scenes)) {
        if (name !== 'alle' && name !== scene) continue;
        const page = await open(figure);
        console.log(await renderScene(page, scene, seconds));
        await page.close();
      }
    }
  } else {
    const page = await open(mode);
    console.log(await (mode === 'bild' ? renderImage(page) : renderVideo(page)));
  }
} finally {
  await browser.close();
}
