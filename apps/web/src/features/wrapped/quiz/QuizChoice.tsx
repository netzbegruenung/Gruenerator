/**
 * Ported from Bundestag Wrapped (github.com/Movm/Bundestag_Wrapped, AGPL-3.0)
 *
 * The one answer control. A native button; after answering it keeps focus and
 * becomes aria-disabled. Status lives in `data-status` (styling) AND in words,
 * never in colour alone.
 */
import { motion, useReducedMotion } from 'motion/react';

import { ENTER } from '../engine/motion';
import { playSound } from '../sound/sounds';

import { type QuizOption } from './engine';

export function QuizChoice({ option, answered }: { option: QuizOption; answered: boolean }) {
  const reduce = useReducedMotion();
  // An own `animate` target detaches the button from the parent's variants, so
  // the feedback has to carry the settled `visible` state; without it the
  // button falls back to `hidden` and the two tiles that matter vanish.
  const settled = { opacity: 1, y: 0 };
  const feedback = reduce
    ? undefined
    : option.status === 'wrong'
      ? { ...settled, x: [0, -6, 6, -3, 3, 0], transition: { duration: 0.3 } }
      : option.status === 'correct'
        ? { ...settled, scale: [1, 1.05, 1], transition: { duration: 0.35 } }
        : undefined;
  return (
    <motion.button
      type="button"
      data-status={option.status}
      aria-disabled={answered || undefined}
      className="wr-choice wr-shaped"
      variants={ENTER.rise}
      animate={feedback}
      onPointerEnter={(event) => {
        if (!answered && event.pointerType === 'mouse') playSound('hover');
      }}
      onClick={() => {
        if (!answered) option.select();
      }}
    >
      <span className="wr-choice__letter" aria-hidden="true">
        {option.letter}
      </span>
      <span className="wr-choice__label">{option.text}</span>
      {option.statusWord && (
        <span className="wr-choice__tag">
          <span aria-hidden="true">{option.status === 'correct' ? '✓' : '✕'} </span>
          <span className="sr-only">, </span>
          {option.statusWord}
        </span>
      )}
    </motion.button>
  );
}
