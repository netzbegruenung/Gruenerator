/**
 * Open comments as PDF text annotations (sticky notes) on the finished pages.
 * Comment coordinates are top-left points in the unrotated frame, like every item;
 * the page's /Rotate does the rest.
 */
import { PDFHexString, PDFString, type PDFPage } from '@cantoo/pdf-lib';

import { toPdfSpace } from './renderEditedPdf.js';

import type { PdfPageRef } from '@gruenerator/contracts';

export type ExportComment = {
  pageId: string;
  x: number;
  y: number;
  body: string;
  authorName: string | null;
  createdAt: string;
  replies: Array<{ body: string; authorName: string | null; createdAt: string }>;
};

const ICON_SIZE = 20;
const UNKNOWN_AUTHOR = 'Unbekannt';

export function addCommentAnnotations(
  page: PDFPage,
  comments: ExportComment[],
  pageRef: PdfPageRef
): void {
  const media = page.getMediaBox();
  const { context } = page.doc;
  for (const comment of comments) {
    if (comment.pageId !== pageRef.id) continue;
    const box = toPdfSpace(
      { x: comment.x, y: comment.y, w: ICON_SIZE, h: ICON_SIZE },
      { width: media.width, height: media.height, x: media.x, y: media.y }
    );
    const contents = [
      comment.body,
      ...comment.replies.map((r) => `— ${r.authorName ?? UNKNOWN_AUTHOR}: ${r.body}`),
    ].join('\n\n');
    const created = new Date(comment.createdAt);
    const annot = context.obj({
      Type: 'Annot',
      Subtype: 'Text',
      Name: 'Comment',
      Rect: [box.x, box.y, box.x + box.w, box.y + box.h],
      T: PDFHexString.fromText(comment.authorName ?? UNKNOWN_AUTHOR),
      Contents: PDFHexString.fromText(contents),
      Open: false,
      F: 4,
      ...(Number.isNaN(created.getTime()) ? {} : { M: PDFString.fromDate(created) }),
    });
    page.node.addAnnot(context.register(annot));
  }
}
