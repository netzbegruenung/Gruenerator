/**
 * Vendored from the assistant-ui Elements registry (@assistant-ui/elements-surfaces),
 * the shared token layer every Element imports. Adopted so that future elements
 * (web-search, math-block, whatever ships next) cost a fetch plus an adapter
 * rather than a rewrite.
 *
 * FIVE deliberate deviations from upstream. Keep them when re-syncing:
 *   1. `collapsePanel` targets RADIX (--radix-collapsible-content-height,
 *      data-[state]); upstream targets Base UI (--collapsible-panel-height,
 *      data-[starting-style]). Our Collapsible comes from @gruenerator/ui.
 *   2. `ShimmerLabel` uses this repo own .shimmer-text (styles/chat.css)
 *      instead of the tw-shimmer package, which we do not install.
 *   3. `live` is the Gruenerator primary, not upstream blue.
 *   4. Imports are relative: packages/chat has no "@/" alias at build time.
 *   5. SwapLabel hoists its two useRef calls out of the `layers` array
 *      literal. Upstream's `[useRef(null), useRef(null)]` gets the hook calls
 *      memoized by babel-plugin-react-compiler (they run only on mount), which
 *      crashes every re-render with React error #311 in production builds.
 */
'use client';

import { useLayoutEffect, useRef, useState } from 'react';

import { cn } from '../../../lib/utils';

import type { ComponentProps } from 'react';

export const paper = 'bg-background border border-border/60 dark:bg-popover';

export const floating = 'bg-background border border-border/60 dark:bg-popover';

export const field = 'bg-foreground/[0.04] dark:bg-foreground/[0.06]';

export const fieldInteractive =
  'bg-foreground/[0.04] transition-colors hover:bg-foreground/[0.07] dark:bg-foreground/[0.06] dark:hover:bg-foreground/[0.09]';

export const pressable =
  'transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.96] motion-reduce:transition-none';

export const ghostButton =
  'flex items-center justify-center rounded-full text-muted-foreground outline-none transition-[background-color,color,scale] duration-150 hover:bg-foreground/[0.06] hover:text-foreground/90 active:scale-[0.96] focus-visible:ring-1 focus-visible:ring-foreground/20 motion-reduce:transition-none dark:hover:bg-foreground/[0.09]';

export const inkButton =
  'bg-foreground text-background transition-[opacity,scale] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:opacity-90 active:scale-[0.96] motion-reduce:transition-none';

export const iconSwap =
  '[grid-area:1/1] transition-[opacity,scale,filter] duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none';

export const iconSwapIn = 'scale-100 opacity-100 blur-none';

export const iconSwapOut = 'scale-[0.25] opacity-0 blur-[4px]';

export const labelSwap =
  'col-start-1 row-start-1 flex w-max items-center gap-1.5 leading-none transition-[opacity,filter] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none';

export const labelSwapIn = 'opacity-100 blur-none';

export const labelSwapOut = 'pointer-events-none select-none opacity-0 blur-[2px]';

export const collapsePanel =
  'overflow-hidden transition-[height] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] data-[state=closed]:h-0 data-[state=open]:h-[var(--radix-collapsible-content-height)] motion-reduce:transition-none';

export const live = 'text-primary dark:text-primary-400';

export const mono = 'font-mono text-[11px] tracking-tight';

export function ShimmerLabel({
  active = true,
  className,
  ...props
}: ComponentProps<'span'> & { active?: boolean }) {
  return (
    <span
      className={cn(active && 'shimmer-text motion-reduce:animate-none', className)}
      {...props}
    />
  );
}

/**
 * Scroll region for content that keeps its own whitespace. `whitespace-pre` in
 * a bounded box clips a long line with no way to reach it, so the rows scroll
 * instead.
 *
 * `codeSurface` wraps all the rows as one block, and the rows are its children.
 * It cannot go on each row: `min-width: 100%` resolves against the scroll
 * container's visible width rather than its scroll width, so a per-row width
 * leaves every row except the longest ending its background at the fold.
 */
export const codeScroll = 'overflow-x-auto';

export const codeSurface = 'w-max min-w-full';

export function SwapLabel({
  active,
  children,
  className,
}: {
  active: 0 | 1;
  children: [React.ReactNode, React.ReactNode];
  className?: string;
}) {
  // The refs MUST be separate statements, not `[useRef(null), useRef(null)]`:
  // babel-plugin-react-compiler@1.0.0 memoizes the array literal INCLUDING the
  // useRef calls into its memo cache, so on every re-render the refs are
  // skipped and the hook order shifts — React error #311 in the production
  // build (the compiler only runs on `vite build`, dev is unaffected).
  const layerA = useRef<HTMLSpanElement>(null);
  const layerB = useRef<HTMLSpanElement>(null);
  const layers = [layerA, layerB];
  const [width, setWidth] = useState<number | null>(null);

  useLayoutEffect(() => {
    const target = layers[active]?.current;
    if (!target) return undefined;
    const measure = () => setWidth(Math.ceil(target.getBoundingClientRect().width));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(target);
    return () => observer.disconnect();
  }, [active]);

  return (
    <span
      style={width === null ? undefined : { width }}
      className={cn(
        'grid overflow-x-clip transition-[width] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none',
        className
      )}
    >
      {children.map((layer, index) => (
        <span
          key={index}
          ref={layers[index]}
          aria-hidden={active !== index}
          className={cn(labelSwap, active === index ? labelSwapIn : labelSwapOut)}
        >
          {layer}
        </span>
      ))}
    </span>
  );
}
