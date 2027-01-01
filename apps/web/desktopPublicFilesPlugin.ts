import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';

import { type Plugin } from 'vite';

/**
 * Canvas art the desktop app loads from the web server instead of carrying
 * ~100 MB of it: `features/image-studio/hostedArt.ts` points the catalogue there,
 * and the nginx in `Dockerfile` allows the webview's origin on both paths.
 */
export const HOSTED_FOR_DESKTOP = ['emoji', 'illustrations'] as const;

/**
 * Files under `public/` that no current code asks for. They stay in the repo and
 * in the web build, where released apps may still request them, but the desktop
 * app only ever loads its own bundle and would carry ~44 MB for nothing.
 */
export const NOT_IN_DESKTOP_BUILD = [
  'kugel-test',
  'imagine/variants',
  'imagine/variants-pure',
  'imagine/green-street-example.png',
  'imagine/green-street-example.webp',
  'imagine/previews/dreizeilen-preview.png',
  'imagine/previews/headline-preview.png',
  'imagine/previews/headline-preview.webp',
  'imagine/previews/info-preview.png',
  'imagine/previews/simple-preview.png',
  'imagine/previews/templates-preview.jpg',
  'imagine/previews/templates-preview.webp',
  'imagine/previews/veranstaltung-preview.png',
  'imagine/previews/vorlagen-preview.jpg',
  'imagine/previews/vorlagen-preview.webp',
  'imagine/previews/zitat-preview.png',
  'imagine/previews/zitat-pure-preview.png',
  'videos/austria-launch.mp4',
  'videos/sharepic-launch.mp4',
  'videos/sharepic-launch-hochkant.mp4',
  'images/webbaukasten_mockup.png',
  'images/Sonnenblume_RGB_gelb.eps',
  'images/IMG_9658.jpg',
  'images/placeholder.png',
] as const;

/**
 * The Python wheels the desktop app loads from the web server (~40 MB, see
 * `services/pythonInterpreter.ts`). Only those of pyodide-lock.json: the lock
 * stays in the app, and Pyodide checks each download against its sha256. The
 * spreadsheet engines (`ENGINE_WHEEL_FILES` in packages/chat runCore.ts) are
 * installed by micropip without that check, so they stay in the app.
 */
const ENGINE_WHEEL = /^(et_xmlfile|openpyxl|xlrd)-/;

export async function hostedWheels(pyodideDir: string): Promise<string[]> {
  const lock = JSON.parse(await readFile(path.join(pyodideDir, 'pyodide-lock.json'), 'utf8')) as {
    packages: Record<string, { file_name: string }>;
  };
  return Object.values(lock.packages)
    .map((entry) => entry.file_name)
    .filter((file) => !ENGINE_WHEEL.test(file));
}

/** Desktop build only: removes the unused and the hosted public files from the output again. */
export function desktopPublicFilesPlugin(): Plugin {
  let outDir = '';
  return {
    name: 'desktop-public-files',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    // Vite copies `public/` before it writes the bundle.
    async writeBundle() {
      const wheels = await hostedWheels(path.join(outDir, 'pyodide'));
      await Promise.all(
        [
          ...HOSTED_FOR_DESKTOP,
          ...NOT_IN_DESKTOP_BUILD,
          ...wheels.map((file) => `pyodide/${file}`),
        ].map((file) => rm(path.join(outDir, file), { recursive: true, force: true }))
      );
    },
  };
}
