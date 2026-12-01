import { type Request } from 'express';

import {
  getPdfDocument,
  type PdfDocumentRow,
} from '../../services/pdfEditor/pdfDocumentRepository.js';
import { type UserProfile } from '../../services/user/types.js';
import { canWriteDocument, checkDocumentAccess } from '../docs/documentAccess.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function requestUserId(req: Request): string {
  const user = req.user as UserProfile | undefined;
  if (!user?.id) throw new Error('Authentication required');
  return user.id;
}

export type PdfAccess =
  { status: 'not_found' } | { status: 'ok'; doc: PdfDocumentRow; canWrite: boolean };

/** Someone who cannot read the document gets `not_found`, never a 403. */
export async function resolvePdfAccess(documentId: string, userId: string): Promise<PdfAccess> {
  if (!UUID.test(documentId)) return { status: 'not_found' };
  const doc = await getPdfDocument(documentId);
  if (!doc) return { status: 'not_found' };
  const access = await checkDocumentAccess(doc, userId);
  if (!access.hasAccess) return { status: 'not_found' };
  return { status: 'ok', doc, canWrite: await canWriteDocument(doc, userId) };
}
