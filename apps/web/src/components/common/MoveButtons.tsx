import { Button } from '@gruenerator/ui';
import { type ReactNode } from 'react';
import {
  PiArrowClockwise,
  PiArrowCounterClockwise,
  PiArrowDown,
  PiArrowLeft,
  PiArrowRight,
  PiArrowUp,
  PiMinus,
  PiPlus,
} from 'react-icons/pi';

export type MoveDirection = 'links' | 'rechts' | 'oben' | 'unten';

const MOVES: { direction: MoveDirection; label: string; icon: ReactNode }[] = [
  { direction: 'links', label: 'Nach links', icon: <PiArrowLeft aria-hidden="true" /> },
  { direction: 'oben', label: 'Nach oben', icon: <PiArrowUp aria-hidden="true" /> },
  { direction: 'unten', label: 'Nach unten', icon: <PiArrowDown aria-hidden="true" /> },
  { direction: 'rechts', label: 'Nach rechts', icon: <PiArrowRight aria-hidden="true" /> },
];

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

/**
 * Single-click alternative to dragging an element on a drawn stage (WCAG 2.5.7): the
 * buttons call the same moves the arrow keys make. Resize and rotate appear only when
 * the caller handles them.
 */
export function MoveButtons({
  name,
  onMove,
  onResize,
  onRotate,
}: {
  /** Who moves, e.g. "Person" or "Sticker Vielfalt"; names the group. */
  name: string;
  onMove: (direction: MoveDirection) => void;
  onResize?: (grow: boolean) => void;
  onRotate?: (clockwise: boolean) => void;
}) {
  return (
    <div role="group" aria-label={`${name} verschieben`} className="flex flex-wrap gap-2">
      {MOVES.map((m) => (
        <IconButton key={m.direction} label={m.label} onClick={() => onMove(m.direction)}>
          {m.icon}
        </IconButton>
      ))}
      {onResize ? (
        <>
          <IconButton label="Kleiner" onClick={() => onResize(false)}>
            <PiMinus aria-hidden="true" />
          </IconButton>
          <IconButton label="Größer" onClick={() => onResize(true)}>
            <PiPlus aria-hidden="true" />
          </IconButton>
        </>
      ) : null}
      {onRotate ? (
        <>
          <IconButton label="Nach links drehen" onClick={() => onRotate(false)}>
            <PiArrowCounterClockwise aria-hidden="true" />
          </IconButton>
          <IconButton label="Nach rechts drehen" onClick={() => onRotate(true)}>
            <PiArrowClockwise aria-hidden="true" />
          </IconButton>
        </>
      ) : null}
    </div>
  );
}
