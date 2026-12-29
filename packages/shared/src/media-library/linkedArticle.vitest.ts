import { beforeEach, describe, expect, it, vi } from 'vitest';

const deleteDocument = vi.fn();
vi.mock('../api/index.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getContractsClient: () => ({ docs: { deleteDocument } }),
}));

const { deleteMediathekItem } = await import('./mediathek.js');
const { deleteRecent } = await import('./recents.js');
const { LinkedArticleError } = await import('./linkedArticle.js');
const { removeOfficeEntry } = await import('./officeEntries.js');

const SENTENCE = 'Dieses Dokument ist ein Artikel auf Anna Grün. Lösche zuerst den Artikel.';
const entry = { kind: 'office', id: 'd1', document_subtype: 'docs' } as never;
const paths = {
  removeOfficeEntry: () => removeOfficeEntry(entry),
  deleteRecent: () => deleteRecent({ kind: 'doc', id: 'd1', subtype: 'docs' }),
  deleteMediathekItem: () => deleteMediathekItem(entry),
};

describe.each(Object.entries(paths))('%s on the document of an article', (_name, run) => {
  beforeEach(() => deleteDocument.mockReset());

  it('passes on the sentence of the 409', async () => {
    deleteDocument.mockResolvedValue({ status: 409, body: { error: SENTENCE } });
    const refused = await run().catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(LinkedArticleError);
    expect(refused).toMatchObject({ message: SENTENCE, documentId: 'd1' });
  });

  it('keeps every other refusal wordless', async () => {
    deleteDocument.mockResolvedValue({ status: 403, body: { error: 'Access denied' } });
    await expect(run()).resolves.not.toBeInstanceOf(Error);
  });
});
