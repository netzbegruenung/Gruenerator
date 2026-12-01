/**
 * Die eine Stelle, an der die API ihr Upload-Verzeichnis festlegt.
 *
 * Standard ist `apps/api/uploads` — im Build `dist/uploads`, das im Image auf
 * das `api-uploads`-Volume zeigt (`apps/api/Dockerfile`). `UPLOADS_DIR` hebt das
 * für alle Unterbäume gleichzeitig auf; ein Dienst, der sich seinen Pfad selbst
 * aus `__dirname` oder `process.cwd()` baut, entzieht sich dem Schalter und
 * schreibt lokal wieder in den eigenen Worktree (#4737).
 */

import path from 'path';
import { fileURLToPath } from 'url';

import { env } from './env.js';

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const UPLOADS_ROOT = env.UPLOADS_DIR
  ? path.resolve(env.UPLOADS_DIR)
  : path.join(apiRoot, 'uploads');

export function uploadsPath(...segments: string[]): string {
  return path.join(UPLOADS_ROOT, ...segments);
}
