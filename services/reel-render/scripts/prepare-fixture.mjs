// Fills fixture/assets for the benchmark composition: GSAP from node_modules
// (no CDN at render time) and a synthetic 60 s test clip, so the repo carries
// no third-party footage. Needs ffmpeg on PATH.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const assets = join(root, 'fixture', 'assets');
mkdirSync(assets, { recursive: true });

const require = createRequire(import.meta.url);
copyFileSync(
  join(dirname(require.resolve('gsap/package.json')), 'dist', 'gsap.min.js'),
  join(assets, 'gsap.min.js')
);

const clip = join(assets, 'reel.mp4');
if (!existsSync(clip)) {
  execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=1080x1920:rate=30:duration=60',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=220:duration=60',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-g',
      '30',
      '-c:a',
      'aac',
      '-shortest',
      clip,
    ],
    { stdio: 'inherit' }
  );
}
console.log(`fixture ready in ${assets}`);
