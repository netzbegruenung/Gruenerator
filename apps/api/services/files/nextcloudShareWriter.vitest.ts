/**
 * Der Writer gegen einen erfundenen WebDAV-Client: wer darf schreiben, und
 * dass nichts überschrieben wird.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import {
  CloudWriteForbiddenError,
  NextcloudShareWriter,
  numberedName,
  permissionsAllowWriting,
  type WriteClientLike,
} from './nextcloudShareWriter.js';

import type { CloudRoot } from './types.js';

const ROOT: CloudRoot = {
  connectionId: 'l1',
  providerId: 'nextcloud-share',
  label: 'Ablage',
  host: 'cloud.example',
  origin: 'own',
  isActive: true,
  secret: 'https://cloud.example/s/Tok',
  writable: true,
};

function fakeClient(taken: Set<string> = new Set()) {
  const calls: string[] = [];
  const client: WriteClientLike = {
    createFolder: vi.fn(async (p: string) => {
      calls.push(`MKCOL ${p}`);
      if (taken.has(p)) return 'exists' as const;
      taken.add(p);
      return 'done' as const;
    }),
    putNew: vi.fn(async (p: string) => {
      calls.push(`PUT ${p}`);
      if (taken.has(p)) return 'exists' as const;
      taken.add(p);
      return 'done' as const;
    }),
    move: vi.fn(async (from: string, to: string) => {
      calls.push(`MOVE ${from} ${to}`);
      if (taken.has(to)) return 'exists' as const;
      taken.add(to);
      return 'done' as const;
    }),
  };
  return { client, calls };
}

function writerWith(client: WriteClientLike) {
  return new NextcloudShareWriter({ createClient: async () => client });
}

describe('permissionsAllowWriting', () => {
  it('needs create, folder, rename and move on the root', () => {
    expect(permissionsAllowWriting('RGDNVCK')).toBe(true);
    expect(permissionsAllowWriting('RGDNVW')).toBe(false);
    expect(permissionsAllowWriting('RG')).toBe(false);
    expect(permissionsAllowWriting(null)).toBe(false);
  });
});

describe('NextcloudShareWriter', () => {
  it('refuses a root without the tick, a shared root and other providers', async () => {
    const { client } = fakeClient();
    const writer = writerWith(client);
    await expect(writer.createFolder({ ...ROOT, writable: false }, 'a')).rejects.toBeInstanceOf(
      CloudWriteForbiddenError
    );
    await expect(
      writer.createFolder({ ...ROOT, origin: 'group' } as CloudRoot, 'a')
    ).rejects.toBeInstanceOf(CloudWriteForbiddenError);
    await expect(
      writer.createFolder({ ...ROOT, providerId: 'onedrive' }, 'a')
    ).rejects.toBeInstanceOf(CloudWriteForbiddenError);
    expect(client.createFolder).not.toHaveBeenCalled();
  });

  it('creates missing parent folders one level at a time', async () => {
    const { client, calls } = fakeClient(new Set(['Presse']));
    const res = await writerWith(client).createFolder(ROOT, 'Presse/2026/Dezember');
    expect(calls).toEqual(['MKCOL Presse', 'MKCOL Presse/2026', 'MKCOL Presse/2026/Dezember']);
    expect(res).toEqual({ path: 'Presse/2026/Dezember', created: true });
  });

  it('gives a taken file name a number instead of overwriting', async () => {
    const { client, calls } = fakeClient(new Set(['Ablage', 'Ablage/Brief.docx']));
    const res = await writerWith(client).saveFile(
      ROOT,
      'Ablage',
      'Brief.docx',
      Buffer.from('x'),
      null
    );
    expect(res.path).toBe('Ablage/Brief (2).docx');
    expect(calls.filter((c) => c.startsWith('PUT'))).toEqual([
      'PUT Ablage/Brief.docx',
      'PUT Ablage/Brief (2).docx',
    ]);
  });

  it('refuses path escapes before any request', async () => {
    const { client } = fakeClient();
    const writer = writerWith(client);
    await expect(writer.move(ROOT, '../x', 'y')).rejects.toThrow();
    await expect(
      writer.saveFile(ROOT, '../oben', 'a.txt', Buffer.from(''), null)
    ).rejects.toThrow();
    expect(client.move).not.toHaveBeenCalled();
    expect(client.putNew).not.toHaveBeenCalled();
  });

  it('does not move onto an existing target', async () => {
    const { client } = fakeClient(new Set(['b.pdf']));
    await expect(writerWith(client).move(ROOT, 'a.pdf', 'b.pdf')).rejects.toThrow(/schon/);
  });

  it('stops a reorganization at the first failure and reports both halves', async () => {
    const { client } = fakeClient(new Set(['Presse/b.pdf']));
    const result = await writerWith(client).reorganize(ROOT, [
      { op: 'create_folder', path: 'Presse' },
      { op: 'move', from: 'b.pdf', to: 'Presse/b.pdf' },
      { op: 'rename', path: 'c.pdf', newName: 'd.pdf' },
    ]);
    expect(result.done).toEqual(['Ordner anlegen: Presse']);
    expect(result.failed?.index).toBe(1);
    expect(result.skipped).toBe(1);
    expect(client.move).toHaveBeenCalledTimes(1);
  });

  it('numbers names before the extension', () => {
    expect(numberedName('Brief.docx', 1)).toBe('Brief.docx');
    expect(numberedName('Brief.docx', 3)).toBe('Brief (3).docx');
    expect(numberedName('README', 2)).toBe('README (2)');
  });
});

describe('nextcloudWriteClient.ts', () => {
  const source = readFileSync(
    new URL('../api-clients/nextcloudWriteClient.ts', import.meta.url),
    'utf8'
  );

  it('never deletes or changes properties', () => {
    for (const verb of ["'DELETE'", "'PROPPATCH'", '.delete(', "'COPY'"]) {
      expect(source, `${verb} in the write client`).not.toContain(verb);
    }
  });

  it('never overwrites', () => {
    expect(source).toContain("'If-None-Match': '*'");
    expect(source).toContain("Overwrite: 'F'");
  });
});
