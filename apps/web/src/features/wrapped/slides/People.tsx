import { motion } from 'motion/react';

import { ENTER } from '../engine/motion';
import { formatCount } from '../format';

export function People({ people }: { people: { person: string; count: number }[] }) {
  return (
    <ol className="wr-people" aria-label="Meistgenannte Köpfe">
      {people.map((p) => (
        <motion.li key={p.person} variants={ENTER.rise} className="wr-people__row">
          <span className="wr-people__name">{p.person}</span>
          <span className="wr-people__count">{formatCount(p.count)}×</span>
        </motion.li>
      ))}
    </ol>
  );
}
