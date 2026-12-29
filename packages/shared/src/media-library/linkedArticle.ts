import { docsErrorSchema } from '@gruenerator/contracts';

import { getContractsClient } from '../api/index.js';

/** The server keeps a document that is a blog article; the message is its sentence for the person. */
export class LinkedArticleError extends Error {
  constructor(
    readonly documentId: string,
    message: string
  ) {
    super(message);
    this.name = 'LinkedArticleError';
  }
}

/** Moves a text document to the Papierkorb; the status, or `LinkedArticleError` for an article. */
export async function deleteTextDocument(id: string): Promise<number> {
  const res = await getContractsClient().docs.deleteDocument({ params: { id } });
  if (res.status === 409) {
    const body = docsErrorSchema.safeParse(res.body);
    if (body.success) throw new LinkedArticleError(id, body.data.error);
  }
  return res.status;
}
