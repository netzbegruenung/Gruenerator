/**
 * The import routes: both run on the authenticated person, a failed model call
 * is a 502 with a readable message (not a bare 500), and saving reports the
 * service's skip reasons unchanged. Project entries (Projekt-Gedächtnis) are
 * written only by active members of the project.
 */
import {
  memoryChatImportPreviewResponseSchema,
  memoryImportPreviewResponseSchema,
  memoryImportResponseSchema,
} from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Request } from 'express';

const imports = vi.hoisted(() => {
  class MemoryImportFailedError extends Error {}
  return {
    preview: vi.fn(),
    previewFromChats: vi.fn(),
    importEntries: vi.fn(),
    MemoryImportFailedError,
  };
});

vi.mock('../../services/memory/memoryImport.js', () => ({
  memoryImport: {
    preview: imports.preview,
    previewFromChats: imports.previewFromChats,
    importEntries: imports.importEntries,
  },
  MemoryImportFailedError: imports.MemoryImportFailedError,
}));
const memory = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), update: vi.fn() }));
const getGroupForMember = vi.hoisted(() => vi.fn());

vi.mock('../../services/memory/index.js', () => ({
  memoryService: memory,
  MemoryRejectedError: class extends Error {},
}));
vi.mock('../../services/groups/groupQueries.js', () => ({ getGroupForMember }));
const isMemoryEnabled = vi.hoisted(() => vi.fn());
vi.mock('../../services/memory/chatHistorySource.js', () => ({ isMemoryEnabled }));

const { memoryContractRouter } = await import('./memoryContractRouter.js');

const req = { user: { id: 'user-1' } } as unknown as Request;

beforeEach(() => {
  imports.preview.mockReset();
  imports.previewFromChats.mockReset();
  isMemoryEnabled.mockReset().mockResolvedValue(true);
  imports.importEntries.mockReset();
  memory.list.mockReset();
  memory.create.mockReset();
  memory.update.mockReset();
  getGroupForMember.mockReset();
});

const G1 = '11111111-1111-4111-8111-111111111111';
const M1 = '22222222-2222-4222-8222-222222222222';

function dbRow(groupId: string | null) {
  const at = new Date('2026-12-03T10:00:00Z');
  return {
    id: M1,
    user_id: 'user-1',
    kind: 'fakt',
    text: 'Aus Köln.',
    source: 'manual',
    thread_id: null,
    group_id: groupId,
    created_at: at,
    updated_at: at,
  };
}

describe('memoryContractRouter project scope', () => {
  it('creates a project entry for a member and returns its groupId', async () => {
    getGroupForMember.mockResolvedValue({ id: G1 });
    memory.create.mockResolvedValue({ row: dbRow(G1), duplicate: false });
    const res = await memoryContractRouter.create({
      req,
      body: { kind: 'fakt', text: 'Aus Köln.', groupId: G1 },
    } as never);

    expect(getGroupForMember).toHaveBeenCalledWith(G1, 'user-1');
    expect(memory.create).toHaveBeenCalledWith(expect.objectContaining({ groupId: G1 }));
    expect(res.status).toBe(200);
    expect((res.body as { memory: { groupId: string } }).memory.groupId).toBe(G1);
  });

  it('refuses a project entry for a non-member with 404 and writes nothing', async () => {
    getGroupForMember.mockResolvedValue(null);
    const res = await memoryContractRouter.create({
      req,
      body: { kind: 'fakt', text: 'Aus Köln.', groupId: G1 },
    } as never);
    expect(res.status).toBe(404);
    expect(memory.create).not.toHaveBeenCalled();
  });

  it('creates a general entry without asking about any project', async () => {
    memory.create.mockResolvedValue({ row: dbRow(null), duplicate: false });
    const res = await memoryContractRouter.create({
      req,
      body: { kind: 'fakt', text: 'Aus Köln.' },
    } as never);
    expect(getGroupForMember).not.toHaveBeenCalled();
    expect(memory.create).toHaveBeenCalledWith(expect.objectContaining({ groupId: null }));
    expect((res.body as { memory: { groupId: string | null } }).memory.groupId).toBeNull();
  });

  it('refuses to edit a project entry once the person is no longer a member', async () => {
    memory.list.mockResolvedValue([dbRow(G1)]);
    getGroupForMember.mockResolvedValue(null);
    const res = await memoryContractRouter.update({
      req,
      params: { id: M1 },
      body: { text: 'Aus Bonn.' },
    } as never);
    expect(res.status).toBe(404);
    expect(memory.update).not.toHaveBeenCalled();
  });
});

describe('memoryContractRouter import', () => {
  it('previews pasted text for the caller', async () => {
    imports.preview.mockResolvedValue({
      candidates: [{ kind: 'fakt', text: 'Wohnt in Leipzig.', status: 'new' }],
      remaining: { entries: 60, chars: 8000 },
    });
    const res = await memoryContractRouter.importPreview({
      req,
      body: { text: 'Text' },
    } as never);

    expect(imports.preview).toHaveBeenCalledWith('user-1', 'Text');
    expect(res.status).toBe(200);
    expect(memoryImportPreviewResponseSchema.parse(res.body).candidates).toHaveLength(1);
  });

  it('answers a failed model call with 502 and a German message', async () => {
    imports.preview.mockRejectedValue(new imports.MemoryImportFailedError('kaputt'));
    const res = await memoryContractRouter.importPreview({
      req,
      body: { text: 'Text' },
    } as never);

    expect(res.status).toBe(502);
    expect(res.body).toEqual({
      message: 'Der Text konnte gerade nicht ausgewertet werden. Versuch es gleich noch einmal.',
    });
  });

  it('turns any other preview failure into a 500', async () => {
    imports.preview.mockRejectedValue(new Error('db down'));
    const res = await memoryContractRouter.importPreview({
      req,
      body: { text: 'Text' },
    } as never);
    expect(res.status).toBe(500);
  });

  it('saves the picked entries for the caller and passes skips through', async () => {
    imports.importEntries.mockResolvedValue({
      created: 1,
      skipped: [{ text: 'voll', reason: 'full' }],
    });
    const entries = [
      { kind: 'fakt', text: 'neu' },
      { kind: 'anweisung', text: 'voll' },
    ];
    const res = await memoryContractRouter.import({ req, body: { entries } } as never);

    expect(imports.importEntries).toHaveBeenCalledWith('user-1', entries);
    expect(res.status).toBe(200);
    expect(memoryImportResponseSchema.parse(res.body)).toEqual({
      created: 1,
      skipped: [{ text: 'voll', reason: 'full' }],
    });
  });
});

describe('memoryContractRouter.importPreviewFromChats', () => {
  it('previews from the chats of the authenticated person and passes threadsRead through', async () => {
    const body = { candidates: [], remaining: { entries: 60, chars: 6000 }, threadsRead: 12 };
    imports.previewFromChats.mockResolvedValue(body);
    const res = await memoryContractRouter.importPreviewFromChats({ req, body: {} } as never);
    expect(imports.previewFromChats).toHaveBeenCalledWith('user-1');
    expect(res.status).toBe(200);
    expect(memoryChatImportPreviewResponseSchema.parse(res.body)).toEqual(body);
  });

  it('refuses with 403 when the profile has the memory switched off, without reading chats', async () => {
    isMemoryEnabled.mockResolvedValue(false);
    const res = await memoryContractRouter.importPreviewFromChats({ req, body: {} } as never);
    expect(isMemoryEnabled).toHaveBeenCalledWith('user-1');
    expect(res.status).toBe(403);
    expect((res.body as { message: string }).message).toContain('Gedächtnis ist ausgeschaltet');
    expect(imports.previewFromChats).not.toHaveBeenCalled();
  });

  it('turns a failed model call into a 502 with a readable message', async () => {
    imports.previewFromChats.mockRejectedValue(new imports.MemoryImportFailedError('x'));
    const res = await memoryContractRouter.importPreviewFromChats({ req, body: {} } as never);
    expect(res.status).toBe(502);
    expect((res.body as { message: string }).message).toContain('Chats');
  });
});
