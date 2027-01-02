import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { uploadsPath } from '../../config/uploadsRoot.js';
import { isRowId } from '../trash/ownedRowTrash.js';

export const MAIL_INBOX_DIR = uploadsPath('mail-inbox');

async function write(filePath: string, content: Buffer): Promise<void> {
  await mkdir(MAIL_INBOX_DIR, { recursive: true });
  await writeFile(filePath, content);
}

function rawPath(file: string): string {
  if (!file.endsWith('.eml') || !isRowId(file.slice(0, -'.eml'.length))) {
    throw new Error('Invalid raw mail file name');
  }
  return path.join(MAIL_INBOX_DIR, file);
}

export function attachmentPath(id: string): string {
  if (!isRowId(id)) throw new Error('Invalid attachment id');
  return path.join(MAIL_INBOX_DIR, id);
}

/** Returns the file name, `<uuid>.eml`. */
export async function storeRaw(raw: Buffer): Promise<string> {
  const file = `${randomUUID()}.eml`;
  await write(rawPath(file), raw);
  return file;
}

export async function storeAttachment(id: string, content: Buffer): Promise<void> {
  await write(attachmentPath(id), content);
}

export async function deleteMessageFiles(
  rawFile: string | null,
  attachmentIds: string[]
): Promise<void> {
  const paths = attachmentIds.map(attachmentPath);
  if (rawFile) paths.push(rawPath(rawFile));
  // `force` ignores a file that is already gone, and nothing else.
  await Promise.all(paths.map((filePath) => rm(filePath, { force: true })));
}

/** The last segment of a sender-chosen file name, without control characters. */
export function safeDownloadName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? '';
  const clean = base.replace(/\p{Cc}/gu, '').trim();
  return clean === '' || clean === '.' || clean === '..' ? 'anhang' : clean;
}
