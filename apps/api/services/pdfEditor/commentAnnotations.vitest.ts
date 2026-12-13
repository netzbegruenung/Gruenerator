import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { addCommentAnnotations, type ExportComment } from './commentAnnotations.js';

import type { PdfPageRef } from '@gruenerator/contracts';

const PAGE_ID = '00000000-0000-4000-8000-000000000001';
const ref: PdfPageRef = {
  id: PAGE_ID,
  source: 'blank',
  index: 0,
  rotation: 0,
  width: 400,
  height: 600,
};
const comment = (over: Partial<ExportComment> = {}): ExportComment => ({
  pageId: PAGE_ID,
  x: 50,
  y: 100,
  body: 'Bitte prüfen: Größe',
  authorName: 'Anna',
  createdAt: '2026-12-01T10:00:00.000Z',
  replies: [],
  ...over,
});

async function readAnnots(doc: PDFDocument, pageIndex = 0) {
  const page = doc.getPage(pageIndex);
  const arr = page.node.Annots();
  if (!arr) return [];
  return arr.asArray().map((r) => {
    const d = doc.context.lookup(r, PDFDict);
    const text = (key: string) => {
      const v = d.get(PDFName.of(key));
      return v instanceof PDFHexString ? v.decodeText() : String(v);
    };
    const rect = d.lookup(PDFName.of('Rect'), PDFArray).asArray() as PDFNumber[];
    return {
      subtype: String(d.get(PDFName.of('Subtype'))),
      name: String(d.get(PDFName.of('Name'))),
      open: String(d.get(PDFName.of('Open'))),
      m: String(d.get(PDFName.of('M'))),
      rect: rect.map((n) => n.asNumber()),
      t: text('T'),
      contents: text('Contents'),
    };
  });
}

describe('addCommentAnnotations', () => {
  it('writes a Text annotation with author, replies and date', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 600]);
    addCommentAnnotations(
      page,
      [
        comment({
          replies: [
            { body: 'Erledigt', authorName: 'Ben', createdAt: '2026-12-01T11:00:00.000Z' },
            { body: 'Danke', authorName: null, createdAt: '2026-12-01T12:00:00.000Z' },
          ],
        }),
        comment({ authorName: null, body: 'Zweite', pageId: PAGE_ID, y: 300 }),
        comment({ pageId: '00000000-0000-4000-8000-000000000002', body: 'Andere Seite' }),
      ],
      ref
    );
    const reloaded = await PDFDocument.load(await doc.save());
    const annots = await readAnnots(reloaded);
    expect(annots).toHaveLength(2);
    expect(annots[0]).toMatchObject({
      subtype: '/Text',
      name: '/Comment',
      open: 'false',
      t: 'Anna',
      contents: 'Bitte prüfen: Größe\n\n— Ben: Erledigt\n\n— Unbekannt: Danke',
    });
    expect(annots[0].m).toContain('D:20261201');
    expect(annots[1].t).toBe('Unbekannt');
  });

  it('places the 20 pt icon at the converted point', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 600]);
    addCommentAnnotations(page, [comment({ x: 50, y: 100 })], ref);
    const [a] = await readAnnots(doc);
    expect(a.rect).toEqual([50, 480, 70, 500]);
  });

  it('uses the unrotated frame on a /Rotate 90 page', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 600]);
    page.setRotation({ type: 'degrees', angle: 90 } as never);
    addCommentAnnotations(page, [comment({ x: 50, y: 100 })], { ...ref, rotation: 90 });
    const [a] = await readAnnots(await PDFDocument.load(await doc.save()));
    expect(a.rect).toEqual([50, 480, 70, 500]);
  });
});
