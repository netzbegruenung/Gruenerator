/**
 * The "pages unchanged" export path of the PDF-Editor: the stored source is
 * edited and saved in place instead of copying its pages into a new document,
 * so the tag structure (`/StructTreeRoot`, `/MarkInfo`, `/Lang`) of the
 * original survives. `copyPages` carries only what hangs off a page, which is
 * why every other export path ends up untagged.
 *
 * Staying in the original document also keeps whatever else hangs off its
 * catalog (metadata, JavaScript, embedded files, outlines). The copy path never
 * carried those, so this path removes them again: an allowlist on the catalog,
 * no /Info, and a sweep of every object that is no longer reachable (pdf-lib
 * serializes unreachable objects).
 */
import {
  type PDFContext,
  type PDFDocument,
  PDFArray,
  PDFDict,
  PDFName,
  type PDFObject,
  PDFRef,
  PDFStream,
} from '@cantoo/pdf-lib';

import type { PdfPageRef } from '@gruenerator/contracts';

/** Catalog entries that survive; everything else is dropped from the original. */
const KEEP_CATALOG_KEYS = new Set(['Type', 'Pages', 'StructTreeRoot', 'MarkInfo', 'Lang']);

/**
 * True when the edited page list IS the source document: one source, every page
 * once, in the original order. Rotation does not matter (it is the page's own
 * /Rotate), deleting, reordering, adding or another source does.
 */
export function pagesAreUnchanged(pages: readonly PdfPageRef[], source: PDFDocument): boolean {
  const first = pages[0];
  if (!first || first.source === 'blank') return false;
  return (
    pages.length === source.getPageCount() &&
    pages.every((p, i) => p.source === first.source && p.index === i)
  );
}

/**
 * Flattening a form removes its widgets, but the tag tree still points at them
 * through /OBJR entries. Remove those dangling references; the (now empty)
 * structure element stays, so nothing else in the tree or the ParentTree moves.
 */
export function pruneDanglingStructRefs(doc: PDFDocument): void {
  const root = doc.catalog.lookupMaybe(PDFName.of('StructTreeRoot'), PDFDict);
  if (!root) return;
  const seen = new Set<PDFDict>();

  const isDangling = (entry: PDFObject): boolean => {
    const dict = entry instanceof PDFRef ? doc.context.lookup(entry) : entry;
    if (!(dict instanceof PDFDict)) return false;
    if (dict.get(PDFName.of('Type')) !== PDFName.of('OBJR')) return false;
    const target = dict.get(PDFName.of('Obj'));
    return target instanceof PDFRef && doc.context.lookup(target) === undefined;
  };

  const visit = (node: PDFDict): void => {
    if (seen.has(node)) return;
    seen.add(node);
    const kids = node.get(PDFName.of('K'));
    if (kids === undefined) return;
    if (kids instanceof PDFArray) {
      for (let i = kids.size() - 1; i >= 0; i--) {
        if (isDangling(kids.get(i))) kids.remove(i);
      }
    } else if (isDangling(kids)) {
      node.delete(PDFName.of('K'));
      return;
    }
    const remaining = node.get(PDFName.of('K'));
    const list = remaining instanceof PDFArray ? remaining.asArray() : remaining ? [remaining] : [];
    for (const entry of list) {
      const child = entry instanceof PDFRef ? doc.context.lookup(entry) : entry;
      if (child instanceof PDFDict) visit(child);
    }
  };
  visit(root);
}

function reachableRefs(context: PDFContext, start: PDFObject): Set<PDFRef> {
  const reached = new Set<PDFRef>();
  const stack: PDFObject[] = [start];
  while (stack.length > 0) {
    const obj = stack.pop();
    if (obj instanceof PDFRef) {
      if (reached.has(obj)) continue;
      reached.add(obj);
      const target = context.lookup(obj);
      if (target) stack.push(target);
    } else if (obj instanceof PDFStream) {
      stack.push(obj.dict);
    } else if (obj instanceof PDFDict) {
      for (const [, value] of obj.entries()) stack.push(value);
    } else if (obj instanceof PDFArray) {
      stack.push(...obj.asArray());
    }
  }
  return reached;
}

/** Drop what the copy path never carried (see the file comment). */
export function stripToCopyPathEquivalent(doc: PDFDocument): void {
  for (const key of doc.catalog.keys()) {
    if (!KEEP_CATALOG_KEYS.has(key.decodeText())) doc.catalog.delete(key);
  }
  delete doc.context.trailerInfo.Info;

  const root = doc.context.trailerInfo.Root;
  if (!root) return;
  const live = reachableRefs(doc.context, root);
  for (const [ref] of doc.context.enumerateIndirectObjects()) {
    if (!live.has(ref)) doc.context.delete(ref);
  }
}
