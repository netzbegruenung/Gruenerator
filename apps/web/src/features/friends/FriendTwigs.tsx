import './friendTwigs.css';

import { type CSSProperties } from 'react';

/** Ein Zweig: `length` in px, `bend` biegt die Spitze zur Seite, `turn` dreht ihn um seinen Ansatz. */
interface Twig {
  length: number;
  bend: number;
  turn: number;
}

const WIDTH = 160;
const ROOT = WIDTH / 2;

/** Was an welchem Rand wächst; die Plätze selbst stehen in `friendTwigs.css`. */
type Place = 'oben' | 'links' | 'rechts' | 'unten-links';
const PLACES: readonly { place: Place; twigs: readonly Twig[] }[] = [
  {
    place: 'oben',
    twigs: [
      { length: 210, bend: 34, turn: -122 },
      { length: 150, bend: -22, turn: -158 },
    ],
  },
  {
    place: 'links',
    twigs: [
      { length: 240, bend: -22, turn: -3 },
      { length: 120, bend: 18, turn: -32 },
    ],
  },
  {
    place: 'rechts',
    twigs: [
      { length: 230, bend: 22, turn: 3 },
      { length: 110, bend: -18, turn: 32 },
    ],
  },
  {
    place: 'unten-links',
    twigs: [
      { length: 130, bend: 18, turn: 10 },
      { length: 150, bend: 26, turn: 38 },
      { length: 110, bend: 18, turn: 66 },
    ],
  },
];

const round = (n: number) => Math.round(n * 10) / 10;

/** Der gebogene Stiel und seine runden Blattpaare, zur Spitze hin kleiner. */
function drawTwig({ length, bend }: Twig) {
  const tip = { x: ROOT + bend, y: 16 };
  const knee = { x: ROOT - bend * 0.3, y: length * 0.45 };
  const at = (t: number) => ({
    x: (1 - t) ** 2 * ROOT + 2 * (1 - t) * t * knee.x + t ** 2 * tip.x,
    y: (1 - t) ** 2 * length + 2 * (1 - t) * t * knee.y + t ** 2 * tip.y,
  });
  const leaf = (t: number, size: number, side: number) => {
    const p = at(t);
    const ahead = at(Math.min(1, t + 0.01));
    const before = at(t - 0.01);
    const along = (Math.atan2(ahead.y - before.y, ahead.x - before.x) * 180) / Math.PI;
    return {
      d: `M0 0C${round(size * 0.3)} ${round(-size * 0.75)} ${round(size * 1.25)} ${round(-size * 0.7)} ${round(size * 1.5)} 0C${round(size * 1.25)} ${round(size * 0.7)} ${round(size * 0.3)} ${round(size * 0.75)} 0 0Z`,
      transform: `translate(${round(p.x)} ${round(p.y)}) rotate(${round(along + side * (66 - 22 * t))})`,
    };
  };
  const pairs = Math.round(length / 27);
  const leaves = Array.from({ length: pairs }, (_, i) => {
    const t = 0.14 + (0.8 * i) / (pairs - 1);
    const size = 19 - 9 * t;
    return [leaf(t, size, -1), leaf(t + 0.02, size * 0.94, 1)];
  }).flat();
  return {
    stem: `M${ROOT} ${length}Q${round(knee.x)} ${round(knee.y)} ${round(tip.x)} ${tip.y}`,
    leaves: [...leaves, leaf(1, 9, 0)],
  };
}

const DRAWN = PLACES.map(({ place, twigs }) => ({
  place,
  twigs: twigs.map((twig) => ({ ...twig, ...drawTwig(twig) })),
}));

function Twigs({ places, className }: { places: readonly Place[]; className: string }) {
  return (
    <div aria-hidden="true" className={className}>
      {DRAWN.filter(({ place }) => places.includes(place)).map(({ place, twigs }) => (
        <div key={place} data-place={place}>
          {twigs.map(({ length, turn, stem, leaves }) => (
            <svg
              key={turn}
              viewBox={`0 0 ${WIDTH} ${length}`}
              width={WIDTH}
              height={length}
              style={{ '--turn': `${turn}deg` } as CSSProperties}
            >
              <path className="friend-twig-stem" d={stem} />
              {leaves.map(({ d, transform }) => (
                <path key={transform} d={d} transform={transform} />
              ))}
            </svg>
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * Eukalyptuszweige, wie Groala einen hält: Sie wachsen von den Rändern der Seite.
 * Reiner Schmuck in den Farben der Seite, nie unter Text.
 */
export const FriendTwigs = () => (
  <Twigs places={['oben', 'unten-links']} className="friend-twigs" />
);

/** Der Zweig hinter den Karten eines Bereichs; der Elternknoten ist `relative`. */
export const FriendSideTwig = ({ side }: { side: 'links' | 'rechts' }) => (
  <Twigs places={[side]} className="friend-twigs friend-twigs-side" />
);
