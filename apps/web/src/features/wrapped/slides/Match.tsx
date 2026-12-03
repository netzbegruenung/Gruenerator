/**
 * The Perfect Match in two forms, with the Landesverband photos of the
 * Marktplatz: a swipe deck for the reveal (the idea of Bundestag Wrapped's
 * match slide) and two postcards for the outro.
 */
import { type LandesverbandId } from '@gruenerator/contracts';
import { LANDESVERBAND_COVERS } from '@gruenerator/shared/marketplace';
import { motion, useReducedMotion, type Variants } from 'motion/react';
import { use, useEffect, useState, type ReactNode } from 'react';

import { lvCardImage } from '../../marketplace/landesverbandCovers';
import { ENTER } from '../engine/motion';
import { SlideActiveContext } from '../engine/StoryContext';
import { lvOption } from '../stories/lvStory';

const AND_LIST = new Intl.ListFormat('de', { type: 'conjunction' });

/** "Fotos: A und B (Unsplash)" for the photos on a slide. */
export function photoCredit(lvIds: readonly LandesverbandId[]): string {
  const authors = [
    ...new Set(lvIds.flatMap((id) => LANDESVERBAND_COVERS[id].credit?.author ?? [])),
  ];
  if (authors.length === 0) return '';
  return `${authors.length === 1 ? 'Foto' : 'Fotos'}: ${AND_LIST.format(authors)} (Unsplash)`;
}

function Photo({
  lvId,
  className,
  named = true,
}: {
  lvId: LandesverbandId;
  className: string;
  named?: boolean;
}) {
  return (
    <span className={className}>
      <img {...lvCardImage(LANDESVERBAND_COVERS[lvId])} alt="" loading="lazy" />
      {named && <span className="wr-photo__name">{lvOption(lvId)}</span>}
    </span>
  );
}

const Heart = ({ className = '' }: { className?: string }) => (
  <span className={`wr-heart ${className}`} aria-hidden="true">
    ♥
  </span>
);

type Phase = 'deck' | 'match' | 'done';

const SWIPE_OUT = { x: '-140%', rotate: -22, opacity: 0 };
/** Resting places of the top three cards; deeper ones wait behind the third. */
const STACK = [
  { x: '0%', y: '0%', rotate: 0, opacity: 1 },
  { x: '-13%', y: '1%', rotate: -7, opacity: 1 },
  { x: '14%', y: '2%', rotate: 9, opacity: 1 },
];
const WAITING = { ...STACK[2], opacity: 0 };
const LIKED = { scale: 0.6, rotate: 6, opacity: 0 };

const PAIR: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.15, delayChildren: 0.1 } },
};
const RESULT: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.12, delayChildren: 0.6 } },
};

/** Waits between the steps of the deck, in ms. */
const FIRST_SWIPE = 1200;
const NEXT_SWIPE = 620;
const BEFORE_LIKE = 600;
const LIKE = 450;
const SETTLE = 1600;

/**
 * Cards are swiped away until the last one, the match, gets a heart; its
 * photo then sits next to the own Landesverband and the result (`children`)
 * comes in. The deck is decoration: the result is in the DOM all along, so
 * a screen reader reads it right away. Reduced motion shows the result.
 */
export function MatchSwipe({
  own,
  deck,
  question,
  children,
}: {
  own: LandesverbandId;
  /** Shown top first; the last one is the match. */
  deck: readonly LandesverbandId[];
  question: string;
  children: ReactNode;
}) {
  const active = use(SlideActiveContext);
  const reduce = useReducedMotion();
  // 0…n-1: cards swiped away; n: matched; n+1: settled.
  const [step, setStep] = useState(0);
  const match = deck.at(-1) ?? own;
  const n = deck.length;

  useEffect(() => {
    if (!active || reduce) return;
    const timers: number[] = [];
    let at = FIRST_SWIPE;
    for (let k = 1; k < n; k++) {
      timers.push(window.setTimeout(() => setStep(k), at));
      at += NEXT_SWIPE - k * 60;
    }
    at += BEFORE_LIKE + LIKE;
    timers.push(window.setTimeout(() => setStep(n), at));
    timers.push(window.setTimeout(() => setStep(n + 1), at + SETTLE));
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      // Back to the full deck, so the reveal plays again on the next visit.
      setStep(0);
    };
  }, [active, reduce, n]);

  const current = reduce ? n + 1 : step;
  const phase: Phase = current > n ? 'done' : current === n ? 'match' : 'deck';
  const gone = Math.min(current, n - 1);
  const revealed = phase !== 'deck';
  const liking = gone === n - 1;

  return (
    <div className="wr-swipe" data-phase={phase}>
      <motion.div
        className="wr-swipe__deck"
        aria-hidden="true"
        animate={{ opacity: revealed ? 0 : 1 }}
        transition={{ duration: 0.4 }}
      >
        <p className="wr-swipe__question">{question}</p>
        <div className="wr-swipe__stack">
          {deck.map((lvId, i) => {
            const pos = i - gone;
            const target =
              pos < 0
                ? SWIPE_OUT
                : i === deck.length - 1 && revealed
                  ? LIKED
                  : (STACK[pos] ?? WAITING);
            return (
              <motion.div
                key={lvId}
                className="wr-swipe__card"
                style={{ zIndex: deck.length - Math.max(pos, 0) }}
                initial={false}
                animate={target}
                transition={
                  pos < 0
                    ? { duration: 0.44, ease: [0.5, 0, 0.75, 0] }
                    : { type: 'spring', stiffness: 260, damping: 26 }
                }
              >
                <Photo lvId={lvId} className="wr-photo wr-photo--card" />
              </motion.div>
            );
          })}
          <div className="wr-swipe__buttons">
            <span className="wr-swipe__btn">✕</span>
            <span className="wr-swipe__btn wr-swipe__btn--like" data-pressed={liking}>
              ♥
            </span>
          </div>
        </div>
      </motion.div>

      <motion.div
        className="wr-swipe__result"
        initial="hidden"
        animate={revealed ? 'visible' : 'hidden'}
        variants={RESULT}
      >
        <motion.div className="wr-swipe__pair" variants={PAIR} aria-hidden="true">
          <motion.span variants={ENTER.pop}>
            <Photo lvId={own} className="wr-photo wr-photo--face wr-photo--own" named={false} />
          </motion.span>
          <motion.span variants={ENTER.pop} className="wr-swipe__heart">
            <Heart className={phase === 'done' ? 'wr-heart--beat' : ''} />
          </motion.span>
          <motion.span variants={ENTER.pop}>
            <Photo lvId={match} className="wr-photo wr-photo--face wr-photo--them" named={false} />
          </motion.span>
        </motion.div>
        {children}
        <motion.p variants={ENTER.fade} className="wr-credit">
          {photoCredit([own, ...deck])}
        </motion.p>
      </motion.div>
    </div>
  );
}

/** Two tilted photo postcards with a heart between them: the match, at rest. */
export function MatchPostcards({ own, match }: { own: LandesverbandId; match: LandesverbandId }) {
  return (
    <motion.figure
      variants={ENTER.rise}
      className="wr-postcards"
      aria-label={`Perfect Match: ${lvOption(own)} und ${lvOption(match)}`}
    >
      <div className="wr-postcards__pair" aria-hidden="true">
        <Photo lvId={own} className="wr-photo wr-photo--postcard wr-photo--left" />
        <Photo lvId={match} className="wr-photo wr-photo--postcard wr-photo--right" />
        <Heart />
      </div>
      <figcaption className="wr-credit">{photoCredit([own, match])}</figcaption>
    </motion.figure>
  );
}
