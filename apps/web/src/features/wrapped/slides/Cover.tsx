import { motion } from 'motion/react';
import { use, type ReactNode } from 'react';

import { ENTER } from '../engine/motion';
import { StoryContext } from '../engine/StoryContext';

import { Display, Eyebrow, Lead, Stage } from './parts';
import { Gear } from './shapes';

/** Nine shape tiles, the gear in the middle: the poster of the cover. */
function CoverGrid() {
  return (
    <motion.div variants={ENTER.pop} className="wr-cover-grid" aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i}>{i === 4 && <Gear />}</span>
      ))}
    </motion.div>
  );
}

export function Cover({
  slideId,
  eyebrow,
  title,
  subtitle,
  children,
}: {
  slideId: string;
  eyebrow: string;
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  const { next } = use(StoryContext);
  return (
    <Stage art={<CoverGrid />}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <Display level={1}>{title}</Display>
      {subtitle && <Lead>{subtitle}</Lead>}
      {children}
      <motion.button
        type="button"
        variants={ENTER.rise}
        className="wr-button wr-button--start"
        onClick={() => next(slideId)}
      >
        Los geht’s
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      </motion.button>
    </Stage>
  );
}
