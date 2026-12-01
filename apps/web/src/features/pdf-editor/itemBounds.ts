import type { PdfBox, PdfItem } from '@gruenerator/contracts';

const INK_PAD = 2;

/** Page-space rectangle an item occupies (ink gets its stroke width as padding). */
export function itemBounds(item: PdfItem): PdfBox {
  switch (item.type) {
    case 'text':
    case 'shape':
    case 'image':
      return item.box;
    case 'highlight':
    case 'redact':
      return unionOf(item.rects);
    case 'ink': {
      const pad = item.width / 2 + INK_PAD;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const path of item.paths) {
        for (let i = 0; i + 1 < path.length; i += 2) {
          minX = Math.min(minX, path[i]);
          maxX = Math.max(maxX, path[i]);
          minY = Math.min(minY, path[i + 1]);
          maxY = Math.max(maxY, path[i + 1]);
        }
      }
      if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 0, h: 0 };
      return { x: minX - pad, y: minY - pad, w: maxX - minX + 2 * pad, h: maxY - minY + 2 * pad };
    }
  }
}

function unionOf(rects: PdfBox[]): PdfBox {
  const minX = Math.min(...rects.map((r) => r.x));
  const minY = Math.min(...rects.map((r) => r.y));
  const maxX = Math.max(...rects.map((r) => r.x + r.w));
  const maxY = Math.max(...rects.map((r) => r.y + r.h));
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export const ITEM_KIND_LABEL: Record<PdfItem['type'], string> = {
  text: 'Text',
  highlight: 'Markierung',
  ink: 'Zeichnung',
  shape: 'Form',
  image: 'Bild',
  redact: 'Schwärzung',
};
