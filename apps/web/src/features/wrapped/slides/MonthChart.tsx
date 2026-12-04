import { motion } from 'motion/react';

import { ENTER } from '../engine/motion';
import { formatCount, monthLabel, monthShort } from '../format';

export function MonthChart({
  monthly,
  strongest,
  label = 'Veröffentlichungen pro Monat',
}: {
  monthly: { month: string; count: number }[];
  strongest: string | null;
  label?: string;
}) {
  const max = Math.max(1, ...monthly.map((m) => m.count));
  return (
    <ol className="wr-months" aria-label={label}>
      {monthly.map((m) => (
        <motion.li
          key={m.month}
          variants={ENTER.rise}
          className="wr-months__col"
          data-strongest={m.month === strongest || undefined}
          aria-label={`${monthLabel(m.month)}: ${formatCount(m.count)}`}
        >
          <span className="wr-months__track" aria-hidden="true">
            <span
              className="wr-months__bar"
              style={{ height: `${Math.max(3, (m.count / max) * 100)}%` }}
            >
              <span className="wr-months__count">{formatCount(m.count)}</span>
            </span>
          </span>
          <span className="wr-months__name" aria-hidden="true">
            {monthShort(m.month)}
          </span>
        </motion.li>
      ))}
    </ol>
  );
}
