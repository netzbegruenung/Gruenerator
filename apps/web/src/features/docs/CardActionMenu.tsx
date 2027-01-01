import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  cn,
} from '@gruenerator/ui';
import { memo, type ReactNode } from 'react';
import {
  FiCopy,
  FiEdit2,
  FiExternalLink,
  FiMoreVertical,
  FiShare2,
  FiTrash2,
} from 'react-icons/fi';

interface CardActionMenuProps {
  ariaLabel: string;
  onOpen?: (e: React.MouseEvent) => void;
  /** Extra items beside „Teilen", e.g. the downloads of a text document. */
  downloads?: ReactNode;
  onShare?: (e: React.MouseEvent) => void;
  onDuplicate?: (e: React.MouseEvent) => void;
  onRename?: (e: React.MouseEvent) => void;
  /** Left out for content someone else owns: the server would refuse it. */
  onDelete?: (e: React.MouseEvent) => void;
  className?: string;
}

/**
 * The „…" menu of a document or board card, grouped like the design and media
 * cards of the Workplace: open, then download and share, then duplicate and
 * rename, the Papierkorb last.
 */
export const CardActionMenu = memo(function CardActionMenu({
  ariaLabel,
  onOpen,
  downloads,
  onShare,
  onDuplicate,
  onRename,
  onDelete,
  className,
}: CardActionMenuProps) {
  const hasShareGroup = !!downloads || !!onShare;
  const hasEditGroup = !!onDuplicate || !!onRename;
  if (!onOpen && !hasShareGroup && !hasEditGroup && !onDelete) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          // icon-xs is a 24px box — fine beside a mouse, too small for a finger.
          // Grow the hit area on touch only, so dense desktop cards are unchanged.
          className={cn(
            'shrink-0 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:opacity-100 max-sm:size-11 max-sm:opacity-100',
            className
          )}
          onClick={(e: React.MouseEvent) => e.stopPropagation()}
          aria-label={ariaLabel}
        >
          <FiMoreVertical size={16} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e: React.MouseEvent) => e.stopPropagation()}>
        {onOpen && (
          <DropdownMenuItem onClick={onOpen}>
            <FiExternalLink size={14} />
            Öffnen
          </DropdownMenuItem>
        )}
        {hasShareGroup && (
          <>
            {onOpen && <DropdownMenuSeparator />}
            {downloads}
            {onShare && (
              <DropdownMenuItem onClick={onShare}>
                <FiShare2 size={14} />
                Teilen
              </DropdownMenuItem>
            )}
          </>
        )}
        {hasEditGroup && (
          <>
            {(onOpen || hasShareGroup) && <DropdownMenuSeparator />}
            {onDuplicate && (
              <DropdownMenuItem onClick={onDuplicate}>
                <FiCopy size={14} />
                Duplizieren
              </DropdownMenuItem>
            )}
            {onRename && (
              <DropdownMenuItem onClick={onRename}>
                <FiEdit2 size={14} />
                Umbenennen
              </DropdownMenuItem>
            )}
          </>
        )}
        {onDelete && (
          <>
            {(onOpen || hasShareGroup || hasEditGroup) && <DropdownMenuSeparator />}
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              <FiTrash2 size={14} />
              In den Papierkorb
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});
