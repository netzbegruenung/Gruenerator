import { type CSSProperties, memo } from 'react';

interface Star {
  className?: string;
  cx: string;
  cy: string;
  r: number;
  fill: string;
  opacity: number;
  style: CSSProperties;
}

/** Same sky on every visit: a fixed seed, half the stars along the Milky Way. */
function createLayers(): { name: string; stars: Star[] }[] {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const layer = (
    name: string,
    count: number,
    [minR, maxR]: [number, number],
    [minO, maxO]: [number, number]
  ) => ({
    name,
    stars: Array.from({ length: count }, (_, i): Star => {
      const x = random() * 100;
      const y = i % 2 ? random() * 100 : 60 - x * 0.5 + (random() + random() + random() - 1.5) * 36;
      return {
        cx: `${x.toFixed(2)}%`,
        cy: `${y.toFixed(2)}%`,
        r: Number((minR + random() * (maxR - minR)).toFixed(2)),
        fill: i % 9 === 0 ? '#ffe9b8' : i % 7 === 0 ? '#bccaf0' : '#ffffff',
        opacity: Number((minO + random() * (maxO - minO)).toFixed(2)),
        style: { animationDelay: `-${(random() * 5).toFixed(1)}s` },
        ...(name === 'near' && i % 2 === 0 && { className: 'next-tw' }),
      };
    }),
  });
  return [
    layer('far', 210, [0.4, 0.9], [0.3, 0.65]),
    layer('mid', 80, [0.8, 1.4], [0.5, 0.9]),
    layer('near', 26, [1.5, 2.5], [0.75, 1]),
  ];
}

const LAYERS = createLayers();

/** Three layers at three speeds. Each is drawn twice side by side, so the drift has no seam. */
export const Starfield = memo(function Starfield() {
  return (
    <div className="next-stars" aria-hidden="true">
      <div className="next-milky-way" />
      {LAYERS.map(({ name, stars }) => (
        <div key={name} className={`next-depth next-depth-${name}`}>
          <div className={`next-drift next-drift-${name}`}>
            {[0, 1].map((copy) => (
              <svg key={copy}>
                {stars.map((star, i) => (
                  <circle key={i} {...star} />
                ))}
              </svg>
            ))}
          </div>
        </div>
      ))}
      <i className="next-shoot" />
      <i className="next-shoot next-shoot-second" />
    </div>
  );
});
