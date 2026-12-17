/**
 * The top bar of the Sites editors (Website and blog article): one quiet bar in three zones —
 * where am I (start), how do I see it (centre, the device size), what happens to it (end). Colour
 * belongs to the publish button only.
 *
 * Built by composition: `EditorTopBar` is only the frame, the parts below take their data as
 * props. Each editor puts its own bar together (`EditorHeader`, the article editor) and binds the
 * parts to its own state; no part reads a store.
 */
import { cn } from '@gruenerator/shared/utils';
import { Button } from '@gruenerator/ui';
import { forwardRef, type ComponentProps, type CSSProperties, type ReactNode } from 'react';
import { FiCornerUpLeft, FiCornerUpRight, FiMonitor, FiSmartphone, FiTablet } from 'react-icons/fi';

export type CanvasDevice = 'desktop' | 'tablet' | 'phone';

/** Widths the page is edited at; `null` fills the canvas. */
export const CANVAS_DEVICE_WIDTH: Record<CanvasDevice, number | null> = {
  desktop: null,
  tablet: 768,
  phone: 375,
};

const DEVICES = [
  { value: 'desktop', label: 'Desktop', icon: FiMonitor },
  { value: 'tablet', label: 'Tablet', icon: FiTablet },
  { value: 'phone', label: 'Handy', icon: FiSmartphone },
] as const satisfies ReadonlyArray<{ value: CanvasDevice; label: string; icon: unknown }>;

const ICON_TONE = 'text-grey-600 hover:text-foreground dark:text-grey-400';

/** A 36 px control with the mouse; 44 px where the bar is touched (the phone layout). */
export const TOUCH = 'max-canvas-mobile:size-11';
/** The same for buttons with text: they keep their width and only grow in height. */
export const TOUCH_TEXT = 'h-9 max-canvas-mobile:h-11';

export function EditorTopBar({
  title,
  start,
  center,
  end,
  compact = false,
  className,
}: {
  /** What is edited, for screen readers (the bar's heading). */
  title: string;
  start: ReactNode;
  center?: ReactNode;
  end: ReactNode;
  /** The page is scrolled down: the bar gives the room to it, as the tab bar below does. */
  compact?: boolean;
  className?: string;
}) {
  return (
    <header
      style={{ '--topbar-h': compact ? '52px' : '64px' } as CSSProperties}
      className={cn(
        'relative flex h-[var(--topbar-h)] shrink-0 items-center gap-xs border-b border-grey-200 bg-background-pure px-sm transition-[height,background-color,border-color] duration-[280ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none dark:border-grey-700 max-canvas-mobile:gap-xxs max-canvas-mobile:px-xs',
        className
      )}
    >
      <h1 className="sr-only">{title}</h1>
      <div className="flex min-w-0 items-center gap-xxs">{start}</div>
      {center && (
        <div className="absolute left-1/2 flex -translate-x-1/2 items-center max-canvas-mobile:hidden">
          {center}
        </div>
      )}
      <div className="ml-auto flex shrink-0 items-center gap-xxs">{end}</div>
    </header>
  );
}

export function TopBarDivider({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('mx-xs h-6 w-px shrink-0 bg-grey-200 dark:bg-grey-700', className)}
    />
  );
}

/** An icon button of the bar; `pressed` marks a toggle that is on. */
export const TopBarIconButton = forwardRef<
  HTMLButtonElement,
  Omit<ComponentProps<typeof Button>, 'variant' | 'size' | 'aria-label'> & {
    label: string;
    pressed?: boolean;
  }
>(function TopBarIconButton({ label, pressed, className, title, ...props }, ref) {
  return (
    <Button
      ref={ref}
      variant="ghost"
      size="icon"
      aria-label={label}
      title={title ?? label}
      aria-pressed={pressed}
      className={cn(
        TOUCH,
        pressed ? 'bg-grey-100 text-foreground dark:bg-grey-800' : ICON_TONE,
        className
      )}
      {...props}
    />
  );
});

/** How saving goes; on a phone only a problem is worth the room. */
export function SaveLabel({ children, quiet }: { children: ReactNode; quiet: boolean }) {
  return (
    <span
      className={cn(
        'ml-xs truncate text-xs text-grey-600 dark:text-grey-400',
        quiet && 'max-sm:hidden'
      )}
    >
      {children}
    </span>
  );
}

/** Desktop, tablet, phone: the width the page is edited at. */
export function DeviceSwitch({
  value,
  onChange,
}: {
  value: CanvasDevice;
  onChange: (device: CanvasDevice) => void;
}) {
  const width = CANVAS_DEVICE_WIDTH[value];
  return (
    <div role="group" aria-label="Gerätegröße" className="flex items-center">
      {DEVICES.map(({ value: device, label, icon: Icon }) => (
        <Button
          key={device}
          variant="ghost"
          size="icon"
          aria-label={label}
          title={label}
          aria-pressed={value === device}
          onClick={() => onChange(device)}
          className={cn(
            'relative',
            value === device
              ? 'text-foreground after:absolute after:inset-x-2 after:bottom-[calc((36px-var(--topbar-h))/2)] after:h-0.5 after:rounded-full after:bg-foreground'
              : ICON_TONE
          )}
        >
          <Icon />
        </Button>
      ))}
      <span className="ml-xs w-14 text-xs tabular-nums text-grey-600 dark:text-grey-400">
        {width ? `${width} px` : ''}
      </span>
    </div>
  );
}

/** Undo and redo of whatever the editor's history is. */
export function HistoryButtons({
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}) {
  return (
    <>
      <TopBarIconButton
        label="Rückgängig"
        title="Rückgängig (⌘Z)"
        onClick={onUndo}
        disabled={!canUndo}
      >
        <FiCornerUpLeft />
      </TopBarIconButton>
      <TopBarIconButton
        label="Wiederholen"
        title="Wiederholen (⇧⌘Z)"
        onClick={onRedo}
        disabled={!canRedo}
        className="max-md:hidden"
      >
        <FiCornerUpRight />
      </TopBarIconButton>
    </>
  );
}
