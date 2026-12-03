import { WRAPPED_EDITION } from '@gruenerator/contracts';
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
      {/* The year is already in the eyebrow; this is its poster form, with the
          underscore from the logo. */}
      <motion.p variants={ENTER.pop} className="wr-hero" aria-hidden="true">
        {WRAPPED_EDITION.id}
        <span className="wr-hero__cursor" />
      </motion.p>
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
