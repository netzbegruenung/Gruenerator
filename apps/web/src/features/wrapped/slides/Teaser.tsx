import { motion } from 'motion/react';

import { ENTER } from '../engine/motion';

import { Display, Lead, Stage } from './parts';
import { Gear } from './shapes';

/**
 * The transition before a reveal: the line that builds up what comes next,
 * an aside under it, and a disc of turning gears. No figures.
 */
export function Teaser({ title, lead }: { title: string; lead: string }) {
  return (
    <Stage
      art={
        <motion.div variants={ENTER.pop} className="wr-teaser-disc" aria-hidden="true">
          <Gear className="wr-teaser-disc__big" />
          <Gear className="wr-teaser-disc__small" spin="ccw" />
        </motion.div>
      }
    >
      <Display>{title}</Display>
      <Lead>{lead}</Lead>
    </Stage>
  );
}
