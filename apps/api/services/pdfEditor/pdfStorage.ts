/**
 * Bytes of PDF-Editor documents: `uploads/pdf-editor/<documentId>/<sourceId>.pdf`
 * and `<imageId>.png|jpg`, on the same volume as `uploads/document-originals`.
 *
 * Removed by the Papierkorb purge (`purgeCollaborativeDocument`, side store) and
 * by account deletion — the `collaborative_documents` FK cascade never reaches files.
 */
import fs from 'fs/promises';
import path from 'path';

import { uploadsPath } from '../../config/uploadsRoot.js';

const DEFAULT_DIR = uploadsPath('pdf-editor');

const SAFE_SEGMENT = /^[A-Za-z0-9_-]{1,64}$/;

/** Read per call so tests can point it at a temp dir. */
export function pdfEditorDir(): string {
  return process.env.PDF_EDITOR_DIR || DEFAULT_DIR;
}

/** Absolute path of `<dir>/<documentId>[/<file>]`; throws if it would leave the dir. */
function resolveSafe(documentId: string, file: string | null): string {
  if (!SAFE_SEGMENT.test(documentId)) throw new Error('Invalid document id');
  const base = pdfEditorDir();
  const resolved =
    file === null ? path.resolve(base, documentId) : path.resolve(base, documentId, file);
  const rel = path.relative(base, resolved);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('Invalid pdf editor path');
  }
  return resolved;
}

function fileName(id: string, ext: string): string {
  if (!SAFE_SEGMENT.test(id)) throw new Error('Invalid file id');
  return `${id}.${ext}`;
}

async function write(documentId: string, file: string, bytes: Buffer): Promise<void> {
  const target = resolveSafe(documentId, file);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, bytes);
}

export async function writeSource(
  documentId: string,
  sourceId: string,
  bytes: Buffer
): Promise<void> {
  await write(documentId, fileName(sourceId, 'pdf'), bytes);
}

export async function readSource(documentId: string, sourceId: string): Promise<Buffer> {
  return fs.readFile(resolveSafe(documentId, fileName(sourceId, 'pdf')));
}

/** Absolute, path-checked location of a source PDF, for `res.sendFile`. */
export function sourceFilePath(documentId: string, sourceId: string): string {
  return resolveSafe(documentId, fileName(sourceId, 'pdf'));
}

export async function removeSource(documentId: string, sourceId: string): Promise<void> {
  await fs.rm(resolveSafe(documentId, fileName(sourceId, 'pdf')), { force: true });
}

export async function writeImage(
  documentId: string,
  imageId: string,
  bytes: Buffer,
  ext: 'png' | 'jpg'
): Promise<void> {
  await write(documentId, fileName(imageId, ext), bytes);
}

export async function readImage(
  documentId: string,
  imageId: string
): Promise<{ bytes: Buffer; mime: string }> {
  for (const [ext, mime] of [
    ['png', 'image/png'],
    ['jpg', 'image/jpeg'],
  ] as const) {
    try {
      return { bytes: await fs.readFile(resolveSafe(documentId, fileName(imageId, ext))), mime };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  throw Object.assign(new Error('Image not found'), { code: 'ENOENT' });
}

/** Absolute path and mime of an uploaded image, for `res.sendFile`; ENOENT if there is none. */
export async function imageFile(
  documentId: string,
  imageId: string
): Promise<{ path: string; mime: string }> {
  for (const [ext, mime] of [
    ['png', 'image/png'],
    ['jpg', 'image/jpeg'],
  ] as const) {
    const candidate = resolveSafe(documentId, fileName(imageId, ext));
    try {
      await fs.access(candidate);
      return { path: candidate, mime };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  throw Object.assign(new Error('Image not found'), { code: 'ENOENT' });
}

export async function removeDocumentFiles(documentId: string): Promise<void> {
  await fs.rm(resolveSafe(documentId, null), { recursive: true, force: true });
}

const PUBLIC_EXPORT_FILE = /^public-export-[0-9a-f]{64}\.pdf$/;

function publicExportName(key: string): string {
  if (!/^[0-9a-f]{64}$/.test(key)) throw new Error('Invalid export key');
  return `public-export-${key}.pdf`;
}

/** Absolute, path-checked location of the cached guest export for `key` (a sha256 hex). */
export function publicExportPath(documentId: string, key: string): string {
  return resolveSafe(documentId, publicExportName(key));
}

export async function publicExportExists(documentId: string, key: string): Promise<boolean> {
  try {
    await fs.access(publicExportPath(documentId, key));
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return false;
  }
}

/** Writes the cached guest export and deletes every older `public-export-*.pdf` of the document. */
export async function writePublicExport(
  documentId: string,
  key: string,
  bytes: Buffer
): Promise<void> {
  const name = publicExportName(key);
  const target = resolveSafe(documentId, name);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const partial = `${target}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.writeFile(partial, bytes);
    await fs.rename(partial, target);
  } catch (error) {
    await fs.rm(partial, { force: true });
    throw error;
  }
  const dir = path.dirname(target);
  for (const entry of await fs.readdir(dir)) {
    if (entry !== name && PUBLIC_EXPORT_FILE.test(entry)) {
      await fs.rm(path.join(dir, entry), { force: true });
    }
  }
}
