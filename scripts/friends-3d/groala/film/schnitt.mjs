#!/usr/bin/env node
/**
 * Puts the rendered scenes, texts and sound together (see README.md).
 *
 *   node film/schnitt.mjs bild <seconds>   one frame of the film
 *   node film/schnitt.mjs film             the whole film
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '../ausgabe');
const FRAMES = join(OUT, 'film');
const FPS = 30;
const FRAME_COUNT = 888;
const PAGES = 3;

const requireWeb = createRequire(join(HERE, '../../../../apps/web/package.json'));
const { chromium } = requireWeb('@playwright/test');

const [mode, seconds] = process.argv.slice(2);
if (mode !== 'film' && !(mode === 'bild' && Number(seconds) >= 0)) {
  console.error('Usage: node film/schnitt.mjs bild <seconds> | film');
  process.exit(1);
}

const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--allow-file-access-from-files'],
});

async function open() {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', (error) => console.error(error.message));
  await page.goto(pathToFileURL(join(HERE, 'film.html')).href);
  return page;
}

async function shoot(page, time) {
  await page.evaluate((t) => window.zeig(t), time);
  return page.screenshot();
}

async function renderEvery(step, start) {
  const page = await open();
  for (let i = start; i < FRAME_COUNT; i += step) {
    const file = join(FRAMES, `${String(i).padStart(4, '0')}.png`);
    writeFileSync(file, await shoot(page, i / FPS));
  }
}

try {
  if (mode === 'bild') {
    const file = join(OUT, `film-${seconds}.png`);
    writeFileSync(file, await shoot(await open(), Number(seconds)));
    console.log(file);
  } else {
    rmSync(FRAMES, { recursive: true, force: true });
    mkdirSync(FRAMES, { recursive: true });
    await Promise.all(Array.from({ length: PAGES }, (_, start) => renderEvery(PAGES, start)));
    const file = join(OUT, 'friends-film.mp4');
    const input = ['-framerate', String(FPS), '-i', join(FRAMES, '%04d.png')];
    const sound = ['-i', join(OUT, 'film-ton.wav')];
    const encode =
      '-c:v libx264 -crf 17 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest -movflags +faststart';
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      ...input,
      ...sound,
      ...encode.split(' '),
      file,
    ]);
    console.log(file);
  }
} finally {
  await browser.close();
}
