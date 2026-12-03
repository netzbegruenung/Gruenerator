import { motion } from 'motion/react';
import { use, type ReactNode } from 'react';

import { ENTER } from '../engine/motion';
import { StoryContext } from '../engine/StoryContext';

import { Display, Eyebrow, Lead } from './parts';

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
    <>
      <Eyebrow>{eyebrow}</Eyebrow>
      <Display level={1}>{title}</Display>
      {subtitle && <Lead>{subtitle}</Lead>}
      {children}
      <motion.button
        type="button"
        variants={ENTER.rise}
        className="wr-button"
        onClick={() => next(slideId)}
      >
        Los geht’s
      </motion.button>
    </>
  );
}
