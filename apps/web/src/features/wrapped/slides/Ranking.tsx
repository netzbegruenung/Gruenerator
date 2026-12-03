import { motion } from 'motion/react';

import { ENTER } from '../engine/motion';

export interface RankingItem {
  label: string;
  /** Written under the name, e.g. "120 · 22 %". */
  detail: string;
}

/** A numbered top list; the first place is set largest. */
export function Ranking({ items, label }: { items: RankingItem[]; label: string }) {
  return (
    <ol className="wr-ranking" aria-label={label}>
      {items.map((item, index) => (
        <motion.li key={item.label} variants={ENTER.rise} className="wr-ranking__row">
          <span className="wr-ranking__place" aria-hidden="true">
            {index + 1}
          </span>
          <span className="wr-ranking__name">{item.label}</span>
          <span className="wr-ranking__detail">{item.detail}</span>
        </motion.li>
      ))}
    </ol>
  );
}
