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

/**
 * The caller picks the name first, so it can remove a file that was only partly written.
 * The stored .eml keeps the full Envelope-to line with all recipients, so it must never
 * be downloadable or exported as is.
 */
export function newRawFileName(): string {
  return `${randomUUID()}.eml`;
}

export async function storeRaw(file: string, raw: Buffer): Promise<void> {
  await write(rawPath(file), raw);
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

const MAX_NAME_LENGTH = 150;
/** A longer "extension" is just part of the name. */
const MAX_EXTENSION_LENGTH = 20;

/** Cuts the middle, by code points: half a surrogate pair cannot be URL-encoded. */
function shorten(name: string): string {
  const chars = Array.from(name);
  if (chars.length <= MAX_NAME_LENGTH) return name;
  const extension = Array.from(path.extname(name));
  const kept = extension.length <= MAX_EXTENSION_LENGTH ? extension : [];
  return [...chars.slice(0, MAX_NAME_LENGTH - kept.length), ...kept].join('');
}

/**
 * The last segment of a sender-chosen file name, without control and format characters
 * (a bidi override would disguise the extension).
 */
export function safeDownloadName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? '';
  const clean = base.replace(/[\p{Cc}\p{Cf}]/gu, '').trim();
  return clean === '' || clean === '.' || clean === '..' ? 'anhang' : shorten(clean);
}
