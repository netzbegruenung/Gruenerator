import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { afterEach, describe, expect, it, vi } from 'vitest';

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function loadWith(value: string | null) {
  vi.resetModules();
  if (value === null) vi.stubEnv('UPLOADS_DIR', '');
  else vi.stubEnv('UPLOADS_DIR', value);
  return import('./uploadsRoot.js');
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('uploadsRoot', () => {
  it('defaults to apps/api/uploads', async () => {
    const { UPLOADS_ROOT, uploadsPath } = await loadWith(null);
    expect(UPLOADS_ROOT).toBe(path.join(apiRoot, 'uploads'));
    expect(uploadsPath('shared-media')).toBe(path.join(apiRoot, 'uploads', 'shared-media'));
  });

  it('moves every subtree when UPLOADS_DIR is set', async () => {
    const { uploadsPath } = await loadWith('/srv/gruenerator-uploads');
    expect(uploadsPath('shared-media', 'abc')).toBe('/srv/gruenerator-uploads/shared-media/abc');
    expect(uploadsPath('board-attachments')).toBe('/srv/gruenerator-uploads/board-attachments');
  });

  // Der Schalter wirkt nur, wenn niemand an ihm vorbei baut: ein Pfad aus
  // `__dirname` oder `process.cwd()` landet lokal wieder im eigenen Worktree (#4737).
  it('no API source builds an uploads path past the helper', () => {
    const offenders: string[] = [];
    const bypass = /'(\.\.\/)+uploads[/']|(__dirname|process\.cwd\(\))\s*,\s*'uploads[/']/;
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (['node_modules', 'dist', 'uploads'].includes(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.ts$/.test(entry.name) && !/\.vitest\.ts$/.test(entry.name)) {
          const src = fs.readFileSync(full, 'utf8').replace(/\s+/g, ' ');
          if (bypass.test(src)) offenders.push(path.relative(apiRoot, full));
        }
      }
    };
    walk(apiRoot);
    expect(offenders).toEqual([]);
  });
});
