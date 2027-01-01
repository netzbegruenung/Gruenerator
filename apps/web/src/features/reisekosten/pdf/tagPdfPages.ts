/**
 * Minimal structure tree for the Reisekosten download (#6269).
 *
 * The pages are drawn flat (the official form's text, the day table, the
 * remarks) or taken over from the person's Belege, so there is no per-element
 * structure to preserve. What a reader can still get is a tagged document with
 * a reading order: one structure element per page, in page order. A drawn page
 * is a paragraph; an attached Beleg is a figure whose alternative text names it.
 *
 * PARTIAL by design: the day table is not a `Table`, and the contents of an
 * attached PDF are not tagged individually. Run after every drawing call:
 * pdf-lib appends later drawing outside the marked-content sequence.
 */
import {
  type PDFArray,
  type PDFDict,
  PDFHexString,
  PDFName,
  PDFNumber,
  type PDFDocument,
} from '@cantoo/pdf-lib';

export interface PageTag {
  tag: 'P' | 'Figure';
  /** Alternative text, for a figure. */
  alt?: string;
}

export function tagPdfPages(pdf: PDFDocument, tags: readonly PageTag[]): void {
  const ctx = pdf.context;
  const pages = pdf.getPages();
  const rootRef = ctx.nextRef();
  const docRef = ctx.nextRef();
  const docKids = ctx.obj([]) as PDFArray;
  const parentNums = ctx.obj([]) as PDFArray;

  pages.forEach((page, i) => {
    const { tag, alt } = tags[i] ?? { tag: 'P' as const };
    const elemRef = ctx.nextRef();
    const elem = ctx.obj({
      Type: 'StructElem',
      S: tag,
      P: docRef,
      Pg: page.ref,
      K: PDFNumber.of(0),
    }) as PDFDict;
    if (tag === 'Figure') elem.set(PDFName.of('Alt'), PDFHexString.fromText(alt || 'Anhang'));
    ctx.assign(elemRef, elem);
    docKids.push(elemRef);

    // The page's whole content is one marked-content sequence, MCID 0.
    page.node.normalize();
    // An empty page has no content stream yet.
    if (!page.node.Contents()) page.node.set(PDFName.of('Contents'), ctx.obj([]));
    const contents = page.node.Contents() as PDFArray;
    contents.insert(0, ctx.register(ctx.stream(`/${tag} <</MCID 0>> BDC\n`)));
    contents.push(ctx.register(ctx.stream('\nEMC')));

    page.node.set(PDFName.of('StructParents'), PDFNumber.of(i));
    // Tab order follows the structure tree.
    page.node.set(PDFName.of('Tabs'), PDFName.of('S'));
    parentNums.push(PDFNumber.of(i));
    parentNums.push(ctx.obj([elemRef]));
  });

  ctx.assign(
    docRef,
    ctx.obj({ Type: 'StructElem', S: 'Document', P: rootRef, K: docKids }) as PDFDict
  );
  ctx.assign(
    rootRef,
    ctx.obj({
      Type: 'StructTreeRoot',
      K: [docRef],
      ParentTree: ctx.obj({ Nums: parentNums }),
      ParentTreeNextKey: PDFNumber.of(pages.length),
    }) as PDFDict
  );
  pdf.catalog.set(PDFName.of('StructTreeRoot'), rootRef);
  pdf.catalog.set(PDFName.of('MarkInfo'), ctx.obj({ Marked: true }));
  // Show the document title, not the file name, in the viewer's title bar.
  pdf.catalog.set(PDFName.of('ViewerPreferences'), ctx.obj({ DisplayDocTitle: true }));
}
