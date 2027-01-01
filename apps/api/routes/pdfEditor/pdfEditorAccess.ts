import { type Request } from 'express';

import {
  canWriteDocument,
  checkDocumentAccess,
  type DocumentAccessSubject,
} from '../../services/docs/documentAccess.js';
import { type DocumentPermissions } from '../../services/docs/types.js';
import {
  getPdfDocument,
  type PdfDocumentRow,
} from '../../services/pdfEditor/pdfDocumentRepository.js';
import { type UserProfile } from '../../services/user/types.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function requestUserId(req: Request): string {
  const user = req.user as UserProfile | undefined;
  if (!user?.id) throw new Error('Authentication required');
  return user.id;
}

export type PdfAccess =
  { status: 'not_found' } | { status: 'ok'; doc: PdfDocumentRow; canWrite: boolean };

/** jsonb→typed and text→enum are boundary casts; the columns carry these shapes by construction. */
function toAccessSubject(doc: PdfDocumentRow): DocumentAccessSubject {
  return {
    id: doc.id,
    created_by: doc.created_by ?? '',
    permissions: doc.permissions as DocumentPermissions | null,
    is_public: doc.is_public ?? false,
    ...(doc.share_mode
      ? { share_mode: doc.share_mode as DocumentAccessSubject['share_mode'] }
      : {}),
  };
}

/** Someone who cannot read the document gets `not_found`, never a 403. */
export async function resolvePdfAccess(documentId: string, userId: string): Promise<PdfAccess> {
  if (!UUID.test(documentId)) return { status: 'not_found' };
  const doc = await getPdfDocument(documentId);
  if (!doc) return { status: 'not_found' };
  const access = await checkDocumentAccess(toAccessSubject(doc), userId);
  if (!access.hasAccess) return { status: 'not_found' };
  return { status: 'ok', doc, canWrite: await canWriteDocument(doc, userId) };
}
