import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

import { greetingWord, PIXEL_H, PIXEL_W, PixelGames, pickPixelGame } from './pixelGames';

/** One frame of game time; the loop catches up in steps of it, at most 100 ms at once. */
const STEP_MS = 16.6;

/**
 * The phone of the empty creator: a pixel game that plays itself until someone tells their
 * story. Tap, arrow keys or space play along. `paused` stops time, the picture stays.
 */
export function PixelGame({ paused, firstName }: { paused: boolean; firstName: string | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<PixelGames | null>(null);
  const pausedRef = useRef(paused);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  const [game] = useState(pickPixelGame);
  const word = greetingWord(firstName);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return undefined;
    const games = new PixelGames(ctx, game, ['HELLO', word]);
    engine.current = games;
    games.draw();
    let raf = 0;
    let last: number | null = null;
    let acc = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!pausedRef.current) {
        acc = Math.min(100, acc + (now - (last ?? now)));
        let moved = false;
        while (acc >= STEP_MS) {
          games.step();
          acc -= STEP_MS;
          moved = true;
        }
        if (moved) games.draw();
      }
      last = now;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      engine.current = null;
    };
  }, [game, word]);

  const at = (e: PointerEvent<HTMLButtonElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * PIXEL_W, ((e.clientY - r.top) / r.height) * PIXEL_H];
  };

  return (
    <button
      type="button"
      aria-label={`Pixelspiel mit dem Schriftzug Hello ${word === 'WORLD' ? 'World' : (firstName ?? '')}. Antippen oder Pfeiltasten benutzen, um mitzuspielen.`}
      className="block h-full w-full cursor-pointer touch-none border-0 bg-transparent p-0"
      onPointerDown={(e) => engine.current?.tap(...at(e))}
      onPointerMove={(e) => engine.current?.hover(at(e)[0])}
      onKeyDown={(e: KeyboardEvent<HTMLButtonElement>) => {
        if (engine.current?.key(e.key)) e.preventDefault();
      }}
    >
      <canvas
        ref={canvas}
        width={PIXEL_W}
        height={PIXEL_H}
        className="block h-full w-full [image-rendering:pixelated]"
      />
    </button>
  );
}
