import { overviewNounCase } from '@gruenerator/shared/notebooks';
import { motion } from 'motion/react';

import { ENTER } from '../engine/motion';
import { formatCount } from '../format';

/** Typical words as chips; the first three are set larger. */
export function Words({ words }: { words: { word: string; count: number }[] }) {
  return (
    <ul className="wr-words" aria-label="Typische Begriffe">
      {words.map((w, i) => (
        <motion.li
          key={w.word}
          variants={ENTER.pop}
          className="wr-words__chip"
          data-large={i < 3 || undefined}
        >
          {overviewNounCase(w.word)}
          <span className="wr-words__count">· {formatCount(w.count)}</span>
        </motion.li>
      ))}
    </ul>
  );
}
