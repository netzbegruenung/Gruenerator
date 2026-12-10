/**
 * Human-readable labels for AcroForm fields. Technical names such as
 * `ort_datum` are what the PDF author typed; people want what the form prints
 * next to the box. Order: `/TU` (the author's own tooltip) → the nearest text on
 * the page → the prettified name.
 */

/** Page text with a TOP-LEFT origin: `y` is the baseline measured from the page top. */
export interface LabelText {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface WidgetBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A label above the widget: its baseline may sit this far over the widget's top. */
const ABOVE_REACH = 14;
/** A label on the same row may end this far left of the widget. */
const LEFT_REACH = 120;
/** Vertical-centre tolerance for "same row". */
const ROW_TOLERANCE = 4;

function prettifyName(name: string): string {
  const spaced = name
    .replace(/[_\-.]+/g, ' ')
    .replace(/([a-zäöüß])([A-ZÄÖÜ])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function nearestLabel(widget: WidgetBox, items: LabelText[]): string | null {
  let best: { str: string; dist: number } | null = null;
  const widgetCentre = widget.y + widget.h / 2;

  for (const it of items) {
    const str = it.str.trim();
    if (!str) continue;
    const overlapsX = it.x < widget.x + widget.w && it.x + it.width > widget.x;
    const above = widget.y - it.y;
    const rightEnd = it.x + it.width;
    const gapLeft = widget.x - rightEnd;
    let dist: number | null = null;

    if (overlapsX && above >= 0 && above <= ABOVE_REACH) {
      dist = above;
    } else if (
      Math.abs(it.y - it.height / 2 - widgetCentre) <= ROW_TOLERANCE &&
      gapLeft >= 0 &&
      gapLeft <= LEFT_REACH
    ) {
      dist = gapLeft;
    }
    if (dist !== null && (!best || dist < best.dist)) best = { str, dist };
  }

  if (!best) return null;
  const cleaned = best.str.replace(/\s*:\s*$/, '').trim();
  return cleaned.length > 0 ? cleaned : null;
}

export function fieldLabel(input: {
  name: string;
  alternateName: string | null;
  nearbyText: string | null;
}): string {
  const tu = input.alternateName?.trim();
  if (tu) return tu;
  const near = input.nearbyText?.trim();
  if (near) return near;
  return prettifyName(input.name) || input.name;
}
