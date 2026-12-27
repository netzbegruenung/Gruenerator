/**
 * The flights of the ship and the cargo bike. A vehicle's path is a function of
 * time; smoke, light trails and petals are placed from the same function, so
 * they always leave the engine where it is at that moment.
 *
 * Only the Web Animations API writes here: when a flight is over, the elements
 * are back in their CSS state. The groups are found by the class names in
 * `RocketShip`, `CargoBike` and `SceneEffects`.
 */

interface Pose {
  x: number;
  y: number;
  /** Degrees. */
  r: number;
  s?: number;
  o: number;
}

interface Spark {
  x: number;
  y: number;
  r?: number;
  s: number;
  /** Differs from `s` for the stretched light trails. */
  sx?: number;
  o?: number;
}

const FRAMES_PER_SECOND = 45;
const SHIP_SECONDS = 7.2;
const BIKE_SECONDS = 8;
const BIKE_DELAY_MS = 450;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const easeOut = (u: number) => 1 - Math.pow(1 - u, 3);
const easeInOut = (u: number) => u * u * (3 - 2 * u);
/** Shoots a little past the end and settles. */
const easeBack = (u: number) => 1 + 2.1 * Math.pow(u - 1, 3) + 1.1 * Math.pow(u - 1, 2);

/** The system setting or the one in the profile. */
export const isMotionReduced = (): boolean =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ||
  document.documentElement.dataset.reduceMotion === 'true';

function play(
  el: Element | null,
  seconds: number,
  frame: (t: number) => Keyframe,
  delay = 0
): Animation | null {
  if (!el) return null;
  const count = Math.ceil(seconds * FRAMES_PER_SECOND);
  const frames = Array.from({ length: count + 1 }, (_, i) => frame((seconds * i) / count));
  return el.animate(frames, { duration: seconds * 1000, delay: delay * 1000 });
}

/** One short effect at a point: smoke, a light trail, a petal. */
function spark(
  el: Element | undefined | null,
  at: number,
  [x, y]: readonly [number, number],
  seconds: number,
  from: Spark,
  to: Spark,
  scale = 1
): void {
  const transform = (p: Spark) =>
    `translate(${(x + p.x).toFixed(1)}px,${(y + p.y).toFixed(1)}px) rotate(${p.r ?? 0}deg) scale(${(p.sx ?? p.s) * scale},${p.s * scale})`;
  el?.animate(
    [
      { transform: transform(from), opacity: from.o },
      { transform: transform(to), opacity: 0 },
    ],
    { duration: seconds * 1000, delay: at * 1000, easing: 'cubic-bezier(.15,.7,.3,1)' }
  );
}

/** Stars and wheels speed up softly and slow down again. */
function surge(els: Iterable<Element>, seconds: number, rate: (t: number) => number): void {
  const running = [...els].flatMap((el) => el.getAnimations());
  const start = performance.now();
  const step = (now: number) => {
    const t = (now - start) / 1000;
    for (const animation of running) animation.playbackRate = t < seconds ? rate(t) : 1;
    if (t < seconds) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

const inFlight = new WeakSet<Element>();

/** The vehicle's box, or null when it is hidden, already flying, or nothing may move. */
function takeOff(page: HTMLElement, selector: string): HTMLElement | null {
  const box = page.querySelector<HTMLElement>(selector);
  if (!box?.offsetWidth || inFlight.has(box) || isMotionReduced()) return null;
  inFlight.add(box);
  return box;
}

function fly(box: HTMLElement, seconds: number, frame: (t: number) => Keyframe): void {
  const land = () => inFlight.delete(box);
  const flight = play(box.querySelector('.next-flight'), seconds, frame);
  if (!flight) {
    land();
    return;
  }
  flight.onfinish = land;
  flight.oncancel = land;
}

export function flyShip(page: HTMLElement): void {
  const box = takeOff(page, '.next-ship');
  if (!box) return;
  const part = (name: string) => box.querySelector(`.next-${name}`);
  const W = page.offsetWidth;
  const x0 = box.offsetLeft;
  const y0 = box.offsetTop;
  const w = box.offsetWidth;
  const h = w * 0.41;
  const scale = Math.max(0.55, Math.min(1, w / 330));

  const pos = (t: number): Required<Pose> => {
    // Shakes on the pad.
    if (t < 0.85) {
      const u = easeOut(clamp(t / 0.75));
      const shake = clamp(t / 0.85);
      return {
        x: -0.13 * w * u + Math.sin(t * 95) * 2.2 * shake,
        y: 0.035 * w * u + Math.cos(t * 80) * 1.6 * shake,
        r: 5 * u,
        s: 1,
        o: 1,
      };
    }
    // Leaves to the right.
    if (t < 2.1) {
      const u = (t - 0.85) / 1.25;
      const a = Math.pow(u, 2.5);
      return {
        x: -0.13 * w + (W - x0 + 0.6 * w) * a,
        y: 0.035 * w - (y0 * 0.75 + 0.1 * w) * Math.pow(u, 2),
        r: 5 - 13 * easeOut(clamp(u * 2)),
        s: 1 - 0.12 * a,
        o: 1,
      };
    }
    // Out of sight; the small one crosses the sky meanwhile.
    if (t < 3.7) return { x: t < 2.9 ? W : -(x0 + 1.5 * w), y: 0.45 * w, r: -4, s: 1.12, o: 0 };
    // Comes back from the left, behind the title.
    if (t < 5.7) {
      const u = (t - 3.7) / 2;
      return {
        x: -(x0 + 1.5 * w) * (1 - easeBack(u)),
        y: 0.45 * w * (1 - easeOut(u)) - Math.sin(u * Math.PI) * 0.12 * w,
        r: -7 * Math.sin(u * Math.PI) + 9 * Math.pow(u, 6),
        s: 1.12 - 0.12 * easeOut(u),
        o: 1,
      };
    }
    // Brakes and swings out.
    const d = t - 5.7;
    return {
      x: 0,
      y: Math.sin(d * 7) * 5 * Math.exp(-2.6 * d) * clamp(d * 8),
      r: 9 * Math.exp(-3.2 * d) * Math.cos(d * 8),
      s: 1,
      o: 1,
    };
  };

  fly(box, SHIP_SECONDS, (t) => {
    const p = pos(t);
    // The last 0.3 s lead back to the resting pose without a jump.
    const { x, y, r, s, o } =
      t > 6.9 ? { x: 0, y: 0, r: (p.r * (SHIP_SECONDS - t)) / 0.3, s: 1, o: 1 } : p;
    return {
      transform: `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${r.toFixed(2)}deg) scale(${s.toFixed(3)})`,
      opacity: o,
    };
  });

  // The engine stutters, ignites, burns and brakes.
  const burn = (t: number) => {
    if (t < 0.35) return 0.25 + Math.abs(Math.sin(t * 38)) * 0.6;
    if (t < 0.85) return 0.8 + (t - 0.35) * 1.9;
    if (t < 2.1) return 2.6 + Math.sin(t * 55) * 0.25;
    if (t < 4.6) return 2.2;
    if (t < 5.5) return 2.2 - (t - 4.6) * 2.1;
    return Math.min(1, 0.31 + (t - 5.5) * 0.7);
  };
  play(part('thrust'), SHIP_SECONDS, (t) => ({
    transform: `scale(${burn(t).toFixed(2)},${(0.75 + burn(t) * 0.25).toFixed(2)})`,
  }));

  // The fins fold in and open for braking.
  const fin = (t: number) => {
    if (t < 0.3) return 0;
    if (t < 0.8) return (t - 0.3) * 2;
    if (t < 4.6) return 1;
    if (t < 5.1) return 1 - (t - 4.6) * 3.4;
    if (t < 6) return -0.7;
    return Math.min(0, -0.7 + (t - 6) * 0.9);
  };
  play(part('fin'), SHIP_SECONDS, (t) => ({
    transform: `rotate(${(-13 * fin(t)).toFixed(1)}deg)`,
  }));
  play(part('fin2'), SHIP_SECONDS, (t) => ({
    transform: `rotate(${(13 * fin(t)).toFixed(1)}deg)`,
  }));

  // The plants under the dome are pressed back and swing after landing.
  const lean = (t: number) => {
    if (t < 0.85) return -5 * t;
    if (t < 2.1) return 15 * easeOut(clamp((t - 0.85) * 2)) - 4;
    if (t < 5) return 9;
    return 9 * Math.exp(-1.7 * (t - 5)) * Math.cos((t - 5) * 8) * clamp((SHIP_SECONDS - t) * 3);
  };
  play(part('plants'), SHIP_SECONDS, (t) => ({ transform: `skewX(${lean(t).toFixed(1)}deg)` }));

  const nozzle = (t: number): [number, number] => {
    const p = pos(t);
    return [x0 + p.x + w * 0.19, y0 + p.y + h * 0.66];
  };
  const puffs = page.querySelectorAll('.next-puff-ship');
  [
    0.12, 0.28, 0.44, 0.58, 0.7, 0.82, 0.95, 1.08, 1.2, 1.32, 1.44, 1.56, 4.75, 4.95, 5.15, 5.35,
  ].forEach((t, i) => {
    const isHot = t > 0.8 && t < 2;
    spark(
      puffs[i],
      t,
      nozzle(t),
      isHot ? 1.5 : 1.2,
      { x: 0, y: 0, s: 0.25, o: 0.75 },
      { x: -46 - (i % 3) * 16, y: (i % 2 ? 18 : -10) + 12, s: isHot ? 1.9 : 1.25 },
      scale
    );
  });
  spark(
    page.querySelector('.next-ring'),
    0.84,
    nozzle(0.86),
    0.9,
    { x: 0, y: 0, s: 0.1, o: 0.9 },
    { x: -20, y: 6, s: 2.6 },
    scale
  );
  page.querySelectorAll('.next-streak').forEach((el, i) => {
    const t = 1.02 + i * 0.13;
    const [x, y] = nozzle(t);
    spark(
      el,
      t,
      [x - 100 - 100 * scale, y - 18 + (i % 3) * 18 * scale],
      0.85,
      { x: 60, y: 0, r: -14, s: 1, sx: 0.2, o: 0.85 },
      { x: -60, y: 14, r: -14, s: 0.6, sx: 1.5 },
      scale
    );
  });

  // Far away it turns and heads back, small.
  play(
    page.querySelector('.next-mini'),
    1.75,
    (t) => {
      const u = t / 1.75;
      const arc = Math.sin(u * Math.PI);
      const x = W + 40 - (W + 160) * u;
      const y = y0 * 0.42 - arc * 26 + 26;
      return {
        opacity: Math.min(1, arc * 3),
        transform: `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${(-6 * Math.cos(u * Math.PI)).toFixed(1)}deg)`,
      };
    },
    2.05
  );

  surge(
    page.querySelectorAll('.next-drift'),
    SHIP_SECONDS,
    (t) =>
      1 +
      11 * Math.exp(-Math.pow((t - 1.75) / 0.6, 2)) +
      5 * Math.exp(-Math.pow((t - 4.2) / 0.5, 2))
  );
}

export function flyBike(page: HTMLElement): void {
  const box = takeOff(page, '.next-bike');
  if (!box) return;
  const part = (name: string) => box.querySelector(`.next-${name}`);
  const W = page.offsetWidth;
  const x0 = box.offsetLeft;
  const y0 = box.offsetTop;
  const w = box.offsetWidth;
  const h = w * 0.83;
  const loopRadius = Math.min(0.62 * w, y0 * 0.42);

  const pos = (t: number): Pose => {
    if (t < 0.45) {
      const u = easeInOut(t / 0.45);
      return { x: -9 * u, y: 5 * u, r: 5 * u, o: 1 };
    }
    // Wheelie.
    if (t < 1.05) {
      const u = easeInOut((t - 0.45) / 0.6);
      return { x: -9 + 22 * u, y: 5 - 5 * u, r: 5 - 33 * u, o: 1 };
    }
    // Looping.
    if (t < 2.55) {
      const u = (t - 1.05) / 1.5;
      const a = (0.25 * u + 0.75 * easeInOut(u)) * 2 * Math.PI;
      return {
        x: 13 + loopRadius * Math.sin(a) + 0.35 * w * u,
        y: -loopRadius * (1 - Math.cos(a)),
        r: -28 * (1 - easeInOut(clamp(u * 1.6))) - (a * 180) / Math.PI,
        o: 1,
      };
    }
    // Leaves to the right.
    if (t < 3.5) {
      const u = (t - 2.55) / 0.95;
      return {
        x: 13 + 0.35 * w + loopRadius * 2.2 * u + (W - x0 + 0.3 * w) * Math.pow(u, 2.4),
        y: -0.22 * w * u * u,
        r: -360 - 9 * easeInOut(clamp(u * 2)),
        o: 1,
      };
    }
    if (t < 4.3) return { x: t < 3.9 ? W : -(x0 + 1.4 * w), y: 0, r: 0, o: 0 };
    // Hops back in from the left.
    if (t < 6.3) {
      const u = (t - 4.3) / 2;
      return {
        x: -(x0 + 1.4 * w) * (1 - easeOut(u)),
        y: -Math.abs(Math.sin(u * Math.PI * 3)) * 0.24 * w * (1 - u),
        r: -11 * Math.cos(u * Math.PI * 6) * (1 - u),
        o: 1,
      };
    }
    const d = t - 6.3;
    return { x: 0, y: 0, r: 5 * Math.sin(d * 9) * Math.exp(-4 * d), o: 1 };
  };

  fly(box, BIKE_SECONDS, (t) => {
    const { x, y, r, o } = pos(t);
    return {
      transform: `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${r.toFixed(2)}deg)`,
      opacity: o,
    };
  });

  const burn = (t: number) => {
    if (t < 0.45) return 0.3 + Math.abs(Math.sin(t * 40)) * 0.5;
    if (t < 3.5) return 1.7 + Math.sin(t * 50) * 0.25;
    if (t < 5.6) return 1.6;
    return Math.max(0.4, 1.6 - (t - 5.6) * 1.8) + clamp((t - 6.4) * 0.6) * 0.6;
  };
  play(part('thrust'), BIKE_SECONDS, (t) => ({
    transform: `scale(${burn(t).toFixed(2)},${(0.8 + burn(t) * 0.2).toFixed(2)})`,
  }));

  // Back in the picture: one wave.
  play(
    part('arm'),
    1.7,
    (t) => {
      const raised = easeInOut(clamp(t / 0.3)) * easeInOut(clamp((1.7 - t) / 0.3));
      return { transform: `rotate(${(-(82 + Math.sin(t * 15) * 17) * raised).toFixed(1)}deg)` };
    },
    6.15
  );

  const puffs = page.querySelectorAll('.next-puff-bike');
  [0.5, 0.75, 1, 1.3, 1.6, 1.9, 2.2, 2.6, 2.8, 3].forEach((t, i) => {
    const p = pos(t);
    const a = (p.r * Math.PI) / 180;
    spark(
      puffs[i],
      t,
      [x0 + p.x + w * 0.5 - Math.cos(a) * w * 0.55, y0 + p.y + h * 0.56 - Math.sin(a) * w * 0.55],
      1.1,
      { x: 0, y: 0, s: 0.2, o: 0.7 },
      { x: -18 * Math.cos(a) - 8, y: -18 * Math.sin(a) + 10, s: 0.95 }
    );
  });
  const petals = page.querySelectorAll('.next-petal');
  [1.35, 1.5, 1.65, 1.8, 1.95, 2.1, 2.7, 4.7, 5, 5.3, 5.6, 5.9].forEach((t, i) => {
    const p = pos(t);
    spark(
      petals[i],
      t,
      [x0 + p.x + w * 0.72, y0 + p.y + h * 0.4],
      1.9 + (i % 3) * 0.4,
      { x: 0, y: 0, r: i * 40, s: 0.6, o: 1 },
      { x: -50 + (i % 5) * 22, y: 80 + (i % 4) * 22, r: i * 40 + 320, s: 1 }
    );
  });

  surge(
    box.querySelectorAll('.next-wheel'),
    BIKE_SECONDS,
    (t) => 1 + 6 * clamp(t / 0.8) * clamp((6.4 - t) / 1.2)
  );
}

/** After the request: the ship at once, the bike right behind it. */
export function flyBoth(page: HTMLElement): void {
  flyShip(page);
  setTimeout(() => flyBike(page), BIKE_DELAY_MS);
}
