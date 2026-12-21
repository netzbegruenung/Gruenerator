import { motion } from 'motion/react';

import { ENTER } from '../engine/motion';

import { Lead } from './parts';
import { Gear } from './shapes';

const BUNDESTAG_WRAPPED = 'https://bundestag-wrapped.de';

/** Seats of a plenary hall: nine rows on a half circle, in a 1440×560 box. */
const SEATS = Array.from({ length: 9 }, (_, row) => {
  const r = 200 + row * 25;
  const n = Math.round((Math.PI * r) / 24);
  return Array.from({ length: n + 1 }, (_, k) => {
    const t = k / n;
    const a = Math.PI * (1 - t);
    return { x: 720 + r * Math.cos(a), y: 440 - r * Math.sin(a), t };
  });
}).flat();

/** The sister project: the year in the Bundestag, wrapped the same way. */
export function Bundestag() {
  return (
    <div className="wr-crossover">
      <motion.div variants={ENTER.pop} className="wr-crossover__hall" aria-hidden="true">
        <svg viewBox="420 160 600 300">
          {SEATS.map((seat) => (
            <circle
              key={`${seat.x.toFixed(1)}-${seat.y.toFixed(1)}`}
              cx={seat.x}
              cy={seat.y}
              r="6.5"
              data-side={seat.t < 0.34 ? 'left' : seat.t < 0.67 ? 'middle' : 'right'}
            />
          ))}
        </svg>
        <Gear />
      </motion.div>
      <motion.p variants={ENTER.rise} className="wr-eyebrow">
        Noch mehr Wrappeds
      </motion.p>
      <motion.h2 variants={ENTER.rise} className="wr-display wr-crossover__title">
        Bundestag <span>Wrapped</span> <span className="wr-crossover__year">2026</span>
      </motion.h2>
      <Lead>Das Jahr im Parlament, genauso verpackt.</Lead>
      <motion.a
        variants={ENTER.rise}
        href={BUNDESTAG_WRAPPED}
        target="_blank"
        rel="noopener noreferrer"
        className="wr-button"
      >
        Zu Bundestag Wrapped
        <span className="sr-only"> (öffnet in neuem Tab)</span>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 17 17 7M8 7h9v9" />
        </svg>
      </motion.a>
    </div>
  );
}
