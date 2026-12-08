import { type ProjectOverviewLayout } from '@gruenerator/contracts';
import { motion, useReducedMotion } from 'motion/react';

/** Ein Block der Miniatur: Lage je Aufbau, unsichtbar, wo er nicht vorkommt. */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  hidden?: boolean;
}

// 112 × 72: links Composer und Inhalt, rechts die 30 px breite Seitenspalte.
const BOXES: Record<string, Record<ProjectOverviewLayout, Box>> = {
  composer: {
    karten: { x: 6, y: 6, w: 64, h: 10 },
    zeitleiste: { x: 6, y: 6, w: 64, h: 10 },
  },
  karte1: {
    karten: { x: 6, y: 20, w: 64, h: 21 },
    zeitleiste: { x: 6, y: 20, w: 64, h: 21, hidden: true },
  },
  karte2: {
    karten: { x: 6, y: 45, w: 64, h: 21 },
    zeitleiste: { x: 6, y: 45, w: 64, h: 21, hidden: true },
  },
  widget1: {
    karten: { x: 76, y: 6, w: 30, h: 18 },
    zeitleiste: { x: 6, y: 21, w: 31, h: 21 },
  },
  widget2: {
    karten: { x: 76, y: 27, w: 30, h: 18 },
    zeitleiste: { x: 39, y: 21, w: 31, h: 21 },
  },
  widget3: {
    karten: { x: 76, y: 48, w: 30, h: 18 },
    zeitleiste: { x: 6, y: 45, w: 31, h: 21 },
  },
  zeitleiste: {
    karten: { x: 76, y: 6, w: 30, h: 60, hidden: true },
    zeitleiste: { x: 76, y: 6, w: 30, h: 60 },
  },
};

const TONE: Record<string, string> = {
  composer: 'bg-card ring-1 ring-grey-300 dark:ring-grey-600',
  karte1: 'bg-card',
  karte2: 'bg-card',
  widget1: 'bg-primary-100 dark:bg-primary-900',
  widget2: 'bg-primary-100 dark:bg-primary-900',
  widget3: 'bg-primary-100 dark:bg-primary-900',
  zeitleiste: 'bg-card',
};

const SPRING = { type: 'spring', stiffness: 260, damping: 30 } as const;

/**
 * Grobe Vorschau des Übersicht-Aufbaus in den Einstellungen. Beim Umschalten
 * wandern die Blöcke an ihren neuen Platz; dazu läuft leise, was den Aufbau
 * ausmacht (Karten rücken nach, in der Zeitleiste kommt ein neuer Eintrag).
 * Mit reduzierter Bewegung steht das Bild still.
 */
export function OverviewLayoutPreview({ layout }: { layout: ProjectOverviewLayout }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <div
      aria-hidden
      className="relative h-[72px] w-[112px] shrink-0 overflow-hidden rounded-[10px] bg-background-alt ring-1 ring-grey-200 dark:ring-grey-700"
    >
      {Object.entries(BOXES).map(([key, byLayout]) => {
        const b = byLayout[layout];
        return (
          <motion.div
            key={key}
            className={`absolute top-0 left-0 rounded-[4px] shadow-[0_1px_2px_rgba(0,0,0,0.06)] ${TONE[key]}`}
            initial={false}
            animate={{ x: b.x, y: b.y, width: b.w, height: b.h, opacity: b.hidden ? 0 : 1 }}
            transition={reduced ? { duration: 0 } : SPRING}
          >
            {key === 'zeitleiste' && <TimelineLines play={!reduced && layout === 'zeitleiste'} />}
            {key === 'karte1' && <CardLines play={!reduced && layout === 'karten'} />}
          </motion.div>
        );
      })}
    </div>
  );
}

/** Drei Einträge mit Punkt; der oberste kommt immer wieder neu herein. */
function TimelineLines({ play }: { play: boolean }) {
  return (
    <div className="flex flex-col gap-[5px] p-[4px]">
      {[0, 1, 2].map((i) => (
        <motion.div
          key={i}
          className="flex items-center gap-[3px]"
          initial={false}
          animate={play && i === 0 ? { opacity: [0, 1, 1], y: [-4, 0, 0] } : { opacity: 1, y: 0 }}
          transition={
            play && i === 0
              ? { duration: 2.4, times: [0, 0.2, 1], repeat: Infinity, ease: 'easeOut' }
              : { duration: 0 }
          }
        >
          <span
            className={`size-[5px] shrink-0 rounded-full ${i === 0 ? 'bg-primary-600' : 'bg-grey-300 dark:bg-grey-600'}`}
          />
          <span className="h-[3px] flex-1 rounded-full bg-grey-200 dark:bg-grey-700" />
        </motion.div>
      ))}
    </div>
  );
}

/** Zwei Textzeilen in der obersten Karte, die beim Umschalten nachrückt. */
function CardLines({ play }: { play: boolean }) {
  return (
    <motion.div
      className="flex flex-col gap-[3px] p-[5px]"
      initial={false}
      animate={play ? { opacity: [0, 1, 1], x: [-6, 0, 0] } : { opacity: 1, x: 0 }}
      transition={
        play
          ? { duration: 2.4, times: [0, 0.2, 1], repeat: Infinity, ease: 'easeOut' }
          : { duration: 0 }
      }
    >
      <span className="h-[3px] w-3/4 rounded-full bg-grey-300 dark:bg-grey-600" />
      <span className="h-[3px] w-1/2 rounded-full bg-grey-200 dark:bg-grey-700" />
    </motion.div>
  );
}
