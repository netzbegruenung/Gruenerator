import { motion } from 'motion/react';

import { ENTER } from '../engine/motion';

import { Hand } from './collage';
import { Display } from './parts';

/**
 * The transition before a reveal: the line that builds up what comes next on
 * a torn piece of paper, the aside under it by hand, and an arrow down to
 * the answer. No figures.
 */
export function Teaser({ title, lead }: { title: string; lead: string }) {
  return (
    <div className="wr-teaser">
      <motion.div variants={ENTER.pop} className="wr-teaser__paper">
        <span className="wr-tape" aria-hidden="true" />
        <Display>{title}</Display>
      </motion.div>
      <Hand>{lead}</Hand>
      <svg className="wr-teaser__arrow" viewBox="0 0 40 90" aria-hidden="true">
        <path d="M18 4 C 26 34, 24 60, 18 84 M8 72 l10 13 l12 -11" />
      </svg>
    </div>
  );
}
