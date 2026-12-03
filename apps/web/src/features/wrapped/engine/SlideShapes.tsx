/**
 * Decorative shapes at the slide edges, chosen by role like the surface
 * (idea from Bundestag Wrapped, github.com/Movm/Bundestag_Wrapped, AGPL-3.0;
 * the forms are our own: the gear from the Grünerator logo, a leaf, a ring).
 * Positions live in wrapped.css under `.wr-shapes--<role>`; the slide keeps
 * its text clear of them through padding, never through stacking order.
 */
import { GEAR_PATH, GEAR_VIEWBOX } from './gear';
import { type SlideRole } from './surfaces';

type Shape = 'gear' | 'leaf' | 'ring';

const ROLE_SHAPES: Record<SlideRole, readonly Shape[]> = {
  cover: ['gear', 'leaf'],
  section: ['gear', 'leaf'],
  quiz: ['gear'],
  info: ['ring', 'gear'],
  reveal: ['gear'],
  share: ['gear'],
  finale: ['gear'],
};

const VIEWBOX = `${GEAR_VIEWBOX.x} ${GEAR_VIEWBOX.y} ${GEAR_VIEWBOX.size} ${GEAR_VIEWBOX.size}`;

export function SlideShapes({ role }: { role: SlideRole }) {
  return (
    <div className={`wr-shapes wr-shapes--${role}`} aria-hidden="true">
      {ROLE_SHAPES[role].map((shape) =>
        shape === 'gear' ? (
          <svg key={shape} className="wr-shape wr-shape--gear" viewBox={VIEWBOX}>
            <path d={GEAR_PATH} />
          </svg>
        ) : (
          <span key={shape} className={`wr-shape wr-shape--${shape}`} />
        )
      )}
    </div>
  );
}
