import fs from 'fs/promises';
import os from 'os';
import path from 'path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  pdfEditorDir,
  publicExportExists,
  publicExportPath,
  readImage,
  readSource,
  removeDocumentFiles,
  writeImage,
  writePublicExport,
  writeSource,
} from './pdfStorage.js';

const DOC = '3f0c9c1e-6f0a-4d6e-9a53-0a1b2c3d4e5f';
let tmp: string;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'pdf-editor-'));
  process.env.PDF_EDITOR_DIR = tmp;
});

afterEach(async () => {
  delete process.env.PDF_EDITOR_DIR;
  await fs.rm(tmp, { recursive: true, force: true });
});

describe('pdfStorage', () => {
  it('honours PDF_EDITOR_DIR', () => {
    expect(pdfEditorDir()).toBe(tmp);
  });

  it('round-trips a source', async () => {
    const bytes = Buffer.from('%PDF-1.7 hello');
    await writeSource(DOC, 'src1', bytes);
    expect((await readSource(DOC, 'src1')).equals(bytes)).toBe(true);
  });

  it('round-trips png and jpg images with their mime', async () => {
    await writeImage(DOC, 'img1', Buffer.from([1, 2]), 'png');
    await writeImage(DOC, 'img2', Buffer.from([3]), 'jpg');
    expect((await readImage(DOC, 'img1')).mime).toBe('image/png');
    expect(await readImage(DOC, 'img2')).toEqual({ bytes: Buffer.from([3]), mime: 'image/jpeg' });
  });

  it('rejects traversal in document and file ids', async () => {
    await expect(writeSource('../evil', 'src1', Buffer.from('x'))).rejects.toThrow();
    await expect(readSource(DOC, '../../etc/passwd')).rejects.toThrow();
    await expect(removeDocumentFiles('..')).rejects.toThrow();
    await expect(removeDocumentFiles('')).rejects.toThrow();
  });

  it('removes the document folder, and tolerates a missing one', async () => {
    await writeSource(DOC, 'src1', Buffer.from('x'));
    await removeDocumentFiles(DOC);
    await expect(fs.stat(path.join(tmp, DOC))).rejects.toThrow();
    await expect(removeDocumentFiles(DOC)).resolves.toBeUndefined();
  });

  it('keeps only the newest cached guest export and removes it with the document', async () => {
    const a = 'a'.repeat(64);
    const b = 'b'.repeat(64);
    await writeSource(DOC, 'src1', Buffer.from('x'));
    await writePublicExport(DOC, a, Buffer.from('one'));
    expect(await publicExportExists(DOC, a)).toBe(true);
    await writePublicExport(DOC, b, Buffer.from('two'));
    expect(await publicExportExists(DOC, a)).toBe(false);
    expect((await fs.readFile(publicExportPath(DOC, b))).toString()).toBe('two');
    expect((await fs.readdir(path.join(tmp, DOC))).sort()).toEqual([
      `public-export-${b}.pdf`,
      'src1.pdf',
    ]);
    await removeDocumentFiles(DOC);
    await expect(fs.stat(path.join(tmp, DOC))).rejects.toThrow();
  });

  it('rejects a cache key that is not a sha256 hex', () => {
    expect(() => publicExportPath(DOC, '../x')).toThrow();
  });
});
