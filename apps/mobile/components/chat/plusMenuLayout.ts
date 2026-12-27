/** Where the plus button is, in window coordinates. */
export interface PlusAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The button's distance to the composer's edge, and so to the card's. */
const INSET = 8;
/** The composer's own distance to the screen edge at rest. */
const EDGE = 20;
const WIDTH = { menu: 208, wide: 274 };
const GREETING_GAP = 24;

/** The card at a level: it lies on the resting composer and grows up from there. */
export function plusMenuFrame({
  anchor,
  wide,
  screenWidth,
  fontScale,
  topLimit,
}: {
  anchor: PlusAnchor;
  wide: boolean;
  screenWidth: number;
  fontScale: number;
  /** Lower edge of the page header, which the card stays below. */
  topLimit: number;
}) {
  const left = Math.max(anchor.x - INSET, EDGE);
  const bottom = anchor.y + anchor.height + INSET;
  const scale = Math.min(Math.max(fontScale, 1), 1.5);
  return {
    left,
    bottom,
    width: Math.min((wide ? WIDTH.wide : WIDTH.menu) * scale, screenWidth - left - EDGE),
    maxHeight: bottom - topLimit,
  };
}

/** How far a greeting moves so the card does not cover it; `null` if there is no room. */
export function greetingShift({
  cardTop,
  textTop,
  textBottom,
  topLimit,
}: {
  cardTop: number;
  textTop: number;
  textBottom: number;
  topLimit: number;
}): number | null {
  const shift = Math.min(0, cardTop - GREETING_GAP - textBottom);
  return textTop + shift < topLimit ? null : shift;
}
