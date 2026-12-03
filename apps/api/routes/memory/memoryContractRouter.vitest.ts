/**
 * The import routes: both run on the authenticated person, a failed model call
 * is a 502 with a readable message (not a bare 500), and saving reports the
 * service's skip reasons unchanged.
 */
import {
  memoryImportPreviewResponseSchema,
  memoryImportResponseSchema,
} from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Request } from 'express';

const imports = vi.hoisted(() => {
  class MemoryImportFailedError extends Error {}
  return { preview: vi.fn(), importEntries: vi.fn(), MemoryImportFailedError };
});

vi.mock('../../services/memory/memoryImport.js', () => ({
  memoryImport: { preview: imports.preview, importEntries: imports.importEntries },
  MemoryImportFailedError: imports.MemoryImportFailedError,
}));
vi.mock('../../services/memory/index.js', () => ({
  memoryService: {},
  MemoryRejectedError: class extends Error {},
}));

const { memoryContractRouter } = await import('./memoryContractRouter.js');

const req = { user: { id: 'user-1' } } as unknown as Request;

beforeEach(() => {
  imports.preview.mockReset();
  imports.importEntries.mockReset();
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
