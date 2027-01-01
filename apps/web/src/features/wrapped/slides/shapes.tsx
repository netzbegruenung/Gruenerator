/**
 * The geometric vocabulary of Wrapped: the gear and the strip of shape
 * cells. Purely decorative, so every piece is hidden from assistive tech.
 * Colours come from the surface tokens in `wrapped.css`; the shapes on
 * tiles and cards are drawn there too (`.wr-shaped`).
 */

const GEAR_PATH =
  'M160 38 171.3 10.4 195.5 14.3 197.7 44 231.7 61.3 257.1 45.6 274.4 62.9 258.7 88.3 276 122.3 305.7 124.5 309.6 148.7 282 160 276 197.7 298.8 217 287.6 238.8 258.7 231.7 231.7 258.7 238.8 287.6 217 298.8 197.7 276 160 282 148.7 309.6 124.5 305.7 122.3 276 88.3 258.7 62.9 274.4 45.6 257.1 61.3 231.7 44 197.7 14.3 195.5 10.4 171.3 38 160 44 122.3 21.2 103 32.4 81.2 61.3 88.3 88.3 61.3 81.2 32.4 103 21.2 122.3 44Z';

/** A turning gear; `spin` sets direction (reduced motion stops it in CSS). */
export function Gear({
  className = '',
  spin = 'cw',
}: {
  className?: string;
  spin?: 'cw' | 'ccw' | 'none';
}) {
  return (
    <svg
      className={`wr-gear ${className}`}
      data-spin={spin}
      viewBox="0 0 320 320"
      aria-hidden="true"
    >
      <path className="wr-gear__body" d={GEAR_PATH} />
      <circle className="wr-gear__hole" cx="160" cy="160" r="52" />
    </svg>
  );
}

/** Four shape cells in a row: the head of a panel. */
export function ShapeStrip() {
  return (
    <div className="wr-strip" aria-hidden="true">
      <span />
      <span>
        <Gear />
      </span>
      <span />
      <span />
    </div>
  );
}
