import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { FiArrowDown, FiArrowUp, FiMoreHorizontal, FiTrash2 } from 'react-icons/fi';

interface ItemControlsProps {
  /** Names the card in the button's label, e.g. its title or "Thema 2". */
  name: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  canRemove: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
}

/** What can be done with one card, behind „⋯“. */
export function ItemControls({
  name,
  canMoveUp,
  canMoveDown,
  canRemove,
  onMoveUp,
  onMoveDown,
  onRemove,
}: ItemControlsProps) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="size-11 shrink-0"
          aria-label={`Mehr zu: ${name}`}
        >
          <FiMoreHorizontal aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="z-[1030]">
        <DropdownMenuItem disabled={!canMoveUp} onSelect={onMoveUp}>
          <FiArrowUp aria-hidden="true" />
          Nach oben
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!canMoveDown} onSelect={onMoveDown}>
          <FiArrowDown aria-hidden="true" />
          Nach unten
        </DropdownMenuItem>
        {canRemove && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onRemove}>
              <FiTrash2 aria-hidden="true" />
              Löschen
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
