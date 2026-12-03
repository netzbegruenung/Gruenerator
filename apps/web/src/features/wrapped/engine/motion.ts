/**
 * Ported from Bundestag Wrapped (github.com/Movm/Bundestag_Wrapped, AGPL-3.0)
 *
 * Only opacity and transform move. `MotionConfig reducedMotion="user"` in the
 * page drops the transforms for people who ask for reduced motion.
 */
import { type Transition, type Variants } from 'motion/react';

const POP: Transition = { type: 'spring', stiffness: 260, damping: 22, mass: 0.9 };
const FADE: Transition = { duration: 0.35, ease: [0.23, 1, 0.32, 1] };

export const ENTER = {
  rise: {
    hidden: { opacity: 0, y: 32 },
    visible: { opacity: 1, y: 0, transition: { ...POP, opacity: FADE } },
  },
  pop: {
    hidden: { opacity: 0, scale: 0.6 },
    visible: { opacity: 1, scale: 1, transition: { ...POP, opacity: FADE } },
  },
  /** Bars grow from their origin; set `transform-origin` on the element. */
  grow: {
    hidden: { scaleX: 0 },
    visible: { scaleX: 1, transition: { duration: 0.8, ease: [0.2, 1.2, 0.4, 1] } },
  },
  fade: { hidden: { opacity: 0 }, visible: { opacity: 1, transition: FADE } },
} satisfies Record<string, Variants>;

export const STAGGER: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } },
};
