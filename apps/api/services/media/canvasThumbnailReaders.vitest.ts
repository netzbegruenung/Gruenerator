/**
 * Every reader of `canvas_documents.thumbnail_url` that answers a client goes
 * through `canvasThumbnailForClient`.
 *
 * The column stores `/api/share/<token>/download`, which only loads with a
 * session cookie. Passing it on looks fine on web and leaves every app tile
 * empty — fixed in the canvas repository, then in recent activity and project
 * content, and it came back in the Mediathek, because each reader translated
 * by hand.
 *
 * The guard reads the SOURCE per file: a file that names the table and the
 * column must call the function, or stand on the allowlist with a reason. The
 * list is exact in both directions. It is file-granular, so a second, raw
 * reader inside a file that already calls the function stays invisible.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const SCAN_ROOTS = ['routes', 'services', 'database', 'utils'];

/** Files that read the column without handing it to a client. */
const INTERNAL_READERS: Record<string, string> = {
  'database/schema/canvas.ts': 'the Drizzle column definition',
  'services/media/thumbnailResolvers.ts': 'resolves a signed thumbs URL to its media row',
  'services/docs/CollaborativeDocumentService.ts': 'deletes the thumbnail file with the canvas',
  'services/sharedMediaFilters.ts': 'only names the column in a comment',
};

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(full);
    if (!entry.name.endsWith('.ts') || /\.(vitest|test)\.ts$/.test(entry.name)) return [];
    return [full];
  });
}

const readers = SCAN_ROOTS.flatMap((root) => sourceFiles(path.join(apiRoot, root)))
  .map((file) => ({
    file: path.relative(apiRoot, file).split(path.sep).join('/'),
    source: fs.readFileSync(file, 'utf8'),
  }))
  .filter(({ source }) => source.includes('canvas_documents') && source.includes('thumbnail_url'));

describe('canvas thumbnail readers', () => {
  it('finds the readers at all', () => {
    expect(readers.length).toBeGreaterThan(Object.keys(INTERNAL_READERS).length);
  });

  it('hands the column to clients only through canvasThumbnailForClient', () => {
    const raw = readers
      .filter(
        ({ file, source }) =>
          !(file in INTERNAL_READERS) && !source.includes('canvasThumbnailForClient(')
      )
      .map(({ file }) => file);
    expect(raw).toEqual([]);
  });

  it('keeps no stale allowlist entries', () => {
    const seen = new Set(readers.map(({ file }) => file));
    expect(Object.keys(INTERNAL_READERS).filter((file) => !seen.has(file))).toEqual([]);
  });
});
