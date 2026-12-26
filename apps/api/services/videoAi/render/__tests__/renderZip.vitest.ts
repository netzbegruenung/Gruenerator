import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import AdmZip from 'adm-zip';
import { expect, it } from 'vitest';

import { postTextsFile, zipChunks } from '../renderZip.js';

it('puts video, cover and texts into a ZIP that opens', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'render-zip-test-'));
  try {
    // More than one read chunk.
    const video = Buffer.alloc(200_000, 'v');
    await fs.writeFile(path.join(dir, 'a.mp4'), video);
    const chunks: Uint8Array[] = [];
    const text = postTextsFile({ instagram: 'Grüße', youtube_shorts: 'Kurz' });
    for await (const chunk of zipChunks([
      { name: 'reel.mp4', path: path.join(dir, 'a.mp4') },
      { name: 'post-texte.txt', text },
    ])) {
      chunks.push(chunk);
    }
    const zip = new AdmZip(Buffer.concat(chunks));
    expect(zip.getEntries().map((e) => e.entryName)).toEqual(['reel.mp4', 'post-texte.txt']);
    expect(zip.readFile('reel.mp4')?.equals(video)).toBe(true);
    expect(zip.readAsText('post-texte.txt')).toContain('YouTube\n\nKurz');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
