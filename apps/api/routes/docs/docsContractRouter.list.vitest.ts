/**
 * listDocuments: PDFs only come back when the client opts in with `include=pdf`.
 * Shipped app binaries never send it and must get exactly the old subtype list.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Request } from 'express';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));

vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));

const { docsContractRouter } = await import('./docsContractRouter.js');
const { DOCS_LIST_WITH_PDF_SUBTYPES, DOCS_ONLY_SUBTYPES } =
  await import('../../services/docs/constants.js');

const list = (q: Record<string, string>) =>
  (
    docsContractRouter.listDocuments as unknown as (a: {
      req: Request;
      query: Record<string, string>;
    }) => Promise<{ status: number }>
  )({ req: { user: { id: 'u1' } } as unknown as Request, query: q });

describe('listDocuments subtype filter', () => {
  beforeEach(() => {
    query.mockReset();
    query.mockResolvedValue([]);
  });

  it('excludes pdf without include', async () => {
    expect((await list({})).status).toBe(200);
    expect(query.mock.calls[0][1][2]).toEqual(DOCS_ONLY_SUBTYPES);
    expect(query.mock.calls[0][1][2]).not.toContain('pdf');
  });

  it('adds pdf with include=pdf', async () => {
    await list({ include: 'pdf' });
    expect(query.mock.calls[0][1][2]).toEqual(DOCS_LIST_WITH_PDF_SUBTYPES);
    expect(query.mock.calls[0][1][2]).toContain('pdf');
  });
});
