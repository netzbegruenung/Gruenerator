import { rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { afterAll, describe, expect, it, vi } from 'vitest';

const tmpDir = vi.hoisted(() => ({ path: '' }));

vi.mock('../../config/uploadsRoot.js', async () => {
  const fs = await import('node:fs');
  const nodeOs = await import('node:os');
  const nodePath = await import('node:path');
  tmpDir.path = fs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'mail-inbox-'));
  return { uploadsPath: (...segments: string[]) => nodePath.join(tmpDir.path, ...segments) };
});

const {
  MAIL_INBOX_DIR,
  attachmentPath,
  deleteMessageFiles,
  newRawFileName,
  safeDownloadName,
  storeAttachment,
  storeRaw,
} = await import('./mailFiles.js');

const ID = '11111111-2222-3333-4444-555555555555';

afterAll(() => rmSync(tmpDir.path, { recursive: true, force: true }));

describe('mailFiles', () => {
  it('stores and deletes the files of a message', async () => {
    const raw = newRawFileName();
    await storeRaw(raw, Buffer.from('roh'));
    await storeAttachment(ID, Buffer.from('anhang'));
    expect(raw).toMatch(/^[0-9a-f-]{36}\.eml$/);
    expect(await readFile(path.join(MAIL_INBOX_DIR, raw), 'utf-8')).toBe('roh');
    expect(await readFile(attachmentPath(ID), 'utf-8')).toBe('anhang');

    await deleteMessageFiles(raw, [ID]);
    await expect(readFile(path.join(MAIL_INBOX_DIR, raw))).rejects.toThrow('ENOENT');
    await expect(readFile(attachmentPath(ID))).rejects.toThrow('ENOENT');
    // Gone already: not an error.
    await expect(deleteMessageFiles(raw, [ID])).resolves.toBeUndefined();
  });

  it('refuses names that are not its own', async () => {
    expect(() => attachmentPath('../x')).toThrow();
    await expect(deleteMessageFiles('../x.eml', [])).rejects.toThrow();
    await expect(storeAttachment('../x', Buffer.from(''))).rejects.toThrow();
  });

  it.each([
    ['../../etc/passwd', 'passwd'],
    ['..\\..\\windows\\system.ini', 'system.ini'],
    ['a\r\nb\u0000.pdf', 'ab.pdf'],
    ['..', 'anhang'],
    ['.', 'anhang'],
    ['ordner/', 'anhang'],
    ['', 'anhang'],
    ['Bericht Ü.pdf', 'Bericht Ü.pdf'],
    ['Rechnung\u202Efdp.exe', 'Rechnungfdp.exe'],
    ['\u200B', 'anhang'],
    [`${'a'.repeat(200)}.pdf`, `${'a'.repeat(146)}.pdf`],
    ['😀'.repeat(200), '😀'.repeat(150)],
  ])('safeDownloadName(%j) → %s', (name, expected) => {
    expect(safeDownloadName(name)).toBe(expected);
  });
});
