import {
  SHAREPIC_ITEM_LABELS,
  type SharepicRegion,
  type SharepicSpec,
  type SharepicTemplateDescriptor,
} from '@gruenerator/contracts';

/**
 * Hit-test for „Bereich markieren“: which fields/elements of the slide lie in
 * the rectangle the person drew. The model gets names, never coordinates.
 *
 * Boxes come from the canvas state's `elements` list (`{ id, x, y, width,
 * height, textKey? }` in canvas pixels, as the editor stores them) — never
 * estimated. A template whose state carries no boxes yields no hit; the caller
 * then falls back to `position`.
 */

interface Box {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function readBoxes(state: Record<string, unknown>, descriptor: SharepicTemplateDescriptor): Box[] {
  const list = state.elements;
  if (!Array.isArray(list)) return [];
  const fieldNames = new Set([
    ...descriptor.textFields.map((f) => f.field),
    ...descriptor.elements.map((e) => e.id),
  ]);
  const { width, height } = descriptor.canvas;
  const boxes: Box[] = [];
  for (const el of list) {
    if (!el || typeof el !== 'object') continue;
    const e = el as Record<string, unknown>;
    if (!num(e.x) || !num(e.y) || !num(e.width) || !num(e.height)) continue;
    const key = [e.textKey, e.id].find(
      (k): k is string => typeof k === 'string' && fieldNames.has(k)
    );
    if (!key) continue;
    boxes.push({
      name: key,
      x: e.x / width,
      y: e.y / height,
      w: e.width / width,
      h: e.height / height,
    });
  }
  return boxes;
}

/** German hint for where the rectangle's centre lies, e.g. „oben rechts“. */
export function regionPosition(region: SharepicRegion): string {
  const cx = region.x + region.w / 2;
  const cy = region.y + region.h / 2;
  const v = cy < 1 / 3 ? 'oben' : cy > 2 / 3 ? 'unten' : 'mittig';
  const h = cx < 1 / 3 ? 'links' : cx > 2 / 3 ? 'rechts' : 'mittig';
  if (v === 'mittig' && h === 'mittig') return 'Mitte';
  if (v === 'mittig') return h;
  if (h === 'mittig') return v;
  return `${v} ${h}`;
}

export function elementsInRegion(
  state: Record<string, unknown>,
  descriptor: SharepicTemplateDescriptor,
  region: SharepicRegion
): { fields: string[]; position: string } {
  const fields: string[] = [];
  for (const b of readBoxes(state, descriptor)) {
    const overlaps =
      b.x < region.x + region.w &&
      b.x + b.w > region.x &&
      b.y < region.y + region.h &&
      b.y + b.h > region.y;
    if (overlaps && !fields.includes(b.name)) fields.push(b.name);
  }
  return { fields, position: regionPosition(region) };
}

/** The instruction the op planner gets: the person's words plus what was marked. */
export function withRegionHint(
  instruction: string,
  hit: { fields: string[]; position: string },
  slideNumber: number | null
): string {
  const where = slideNumber != null ? ` auf Folie ${slideNumber}` : '';
  const hint =
    hit.fields.length > 0
      ? `Markiert${where}; gemeint sind: ${hit.fields.join(', ')}.`
      : `Markierter Bereich ohne Element${where}, Lage: ${hit.position}.`;
  return `${instruction}\n\n(${hint})`;
}

/** State of the slide the region names: `pages[region.page].state` for decks, else the flat state. */
export function stateForRegion(
  state: Record<string, unknown>,
  region: SharepicRegion
): Record<string, unknown> {
  const pages = state.pages;
  if (Array.isArray(pages) && pages.length > 0) {
    const page = pages[region.page] as { state?: unknown } | undefined;
    if (page && page.state && typeof page.state === 'object')
      return page.state as Record<string, unknown>;
  }
  return state;
}

/**
 * The marked region for a creator sharepic. A creator spec carries no element
 * boxes (the composer lays the items out), so there is nothing to hit-test:
 * the model gets the position plus the slide's items in reading order, and a
 * slide with one item names it outright.
 */
export function creatorRegionHint(
  instruction: string,
  spec: SharepicSpec,
  region: SharepicRegion
): string {
  const page = Math.min(Math.max(region.page, 0), spec.slides.length - 1);
  const slide = spec.slides[page];
  const names = slide ? slide.items.map((item) => SHAREPIC_ITEM_LABELS[item.type]) : [];
  const where = spec.slides.length > 1 ? ` auf Folie ${page + 1}` : '';
  const position = regionPosition(region);
  const hint =
    names.length === 1
      ? `Markiert${where}; gemeint ist: ${names[0]} (Lage: ${position}).`
      : `Markierter Bereich${where}, Lage: ${position}.${
          names.length > 0 ? ` Elemente der Folie von oben nach unten: ${names.join(', ')}.` : ''
        }`;
  return `${instruction}\n\n(${hint})`;
}
