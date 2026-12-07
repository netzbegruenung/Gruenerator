import { useCollaborators } from '@gruenerator/collab';
import { EditableTitle } from '@gruenerator/shared/components/EditableTitle';
import { memo } from 'react';
import { FiArrowLeft } from 'react-icons/fi';
import { PiStar, PiStarFill } from 'react-icons/pi';

import { useHostAwareBack } from '../../../hooks/useHostAwareBack';
import { hasNativeEditorBar } from '../../../hooks/useNativeEditorBar';
import useSidebarFavouritesStore, { useIsFavourite } from '../../../stores/sidebarFavouritesStore';

import { BoardDropdown } from './BoardDropdown';
import { PresenceAvatars } from './PresenceAvatars';

import type { DeckExportFormat } from '../transfer/exportDeck';
import type { BoardSettingsSection } from './board-overview/settings/BoardSettingsOverlay';
import type { HocuspocusProvider } from '@hocuspocus/provider';

import { startTabLink } from '@/utils/startpage';

interface BoardInlineHeaderProps {
  title: string;
  boardId: string;
  isConnected: boolean;
  isSynced: boolean;
  isArchived: boolean;
  /** Connection is read-only: no rename, plus a "Nur Ansicht" badge. */
  readOnly?: boolean;
  expertMode: boolean;
  provider: HocuspocusProvider | null;
  onDelete: () => void;
  onArchiveToggle: () => void;
  onExpertModeToggle: () => void;
  onRename: (title: string) => void;
  onOpenSettings?: () => void;
  onOpenActivity?: () => void;
  onDuplicate?: () => void;
  onExport?: (format: DeckExportFormat) => void;
  onOpenFullSettings?: (section: BoardSettingsSection) => void;
  compact?: boolean;
}

export const BoardInlineHeader = memo(function BoardInlineHeader({
  title,
  boardId,
  isConnected,
  isSynced,
  isArchived,
  readOnly,
  expertMode,
  provider,
  onDelete,
  onArchiveToggle,
  onExpertModeToggle,
  onRename,
  onOpenSettings,
  onOpenActivity,
  onDuplicate,
  onExport,
  onOpenFullSettings,
  compact,
}: BoardInlineHeaderProps) {
  const handleBack = useHostAwareBack(startTabLink('arbeiten'));
  const collaborators = useCollaborators(provider);
  const isFavourite = useIsFavourite(boardId);
  const toggleFavourite = useSidebarFavouritesStore((s) => s.toggleFavourite);

  const menu = (
    <BoardDropdown
      boardId={boardId}
      title={title}
      isArchived={isArchived}
      readOnly={readOnly}
      expertMode={expertMode}
      onDelete={onDelete}
      onArchiveToggle={onArchiveToggle}
      onExpertModeToggle={onExpertModeToggle}
      onRename={onRename}
      onOpenSettings={onOpenSettings}
      onOpenActivity={onOpenActivity}
      onDuplicate={onDuplicate}
      onExport={onExport}
      onOpenFullSettings={onOpenFullSettings}
      isFavourite={isFavourite}
      onToggleFavourite={() => toggleFavourite(boardId)}
    />
  );

  // The app draws the bar natively; the menu stays mounted for its dialogs and
  // its half of the bridge, see `BoardDropdown`.
  if (hasNativeEditorBar()) return menu;

  const showStatusDot = !isConnected || !isSynced;
  const statusClass = !isConnected ? 'bg-red-500' : 'bg-yellow-500';

  return (
    <div
      className={`z-10 flex w-full items-center justify-between gap-sm ${compact ? 'px-sm py-xs' : 'px-xs py-xs sm:p-lg'}`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-sm">
        <button
          onClick={handleBack}
          className="flex shrink-0 items-center text-grey-500 hover:text-foreground transition-colors bg-transparent border-none cursor-pointer p-1 max-sm:p-[14px] rounded-md hover:bg-grey-100 dark:hover:bg-[#2a2a2a]"
          aria-label="Zurück zur Board-Liste"
        >
          <FiArrowLeft size={compact ? 16 : 18} />
        </button>
        {/* eslint-disable-next-line jsx-a11y/heading-has-content -- `as="h1"` wird
            über polymorphicPropName als Überschrift erkannt, der Text kommt aber
            über `title`, nicht über children. */}
        <EditableTitle
          as="h1"
          title={title}
          editable={!readOnly}
          activateOn="doubleClick"
          onTitleChange={onRename}
          className={`${compact ? 'text-sm' : 'text-lg sm:text-2xl'} font-bold tracking-tight text-foreground-heading m-0 min-w-0 truncate`}
          inputClassName={`${compact ? 'text-sm' : 'text-lg sm:text-2xl'} font-bold tracking-tight text-foreground-heading m-0 bg-transparent border-none outline-none`}
          editableClassName="cursor-pointer"
        />
        {readOnly && (
          <span className="shrink-0 text-xs text-grey-500 bg-grey-100 dark:bg-grey-800 dark:text-grey-300 px-2 py-0.5 rounded">
            Nur Ansicht
          </span>
        )}
        {showStatusDot && <div className={`w-2 h-2 rounded-full shrink-0 ${statusClass}`} />}
      </div>

      <div className="flex shrink-0 items-center justify-end gap-sm">
        <PresenceAvatars collaborators={collaborators} />
        <button
          onClick={() => toggleFavourite(boardId)}
          aria-label={isFavourite ? 'Aus Favoriten entfernen' : 'Zu Favoriten'}
          title={isFavourite ? 'Aus Favoriten entfernen' : 'Zu Favoriten'}
          // On a phone the star lives in the board menu, so the title keeps the row.
          className="flex items-center justify-center w-7 h-7 max-sm:hidden rounded-md hover:bg-grey-100 dark:hover:bg-[#2a2a2a] bg-transparent border-none cursor-pointer transition-colors"
        >
          {isFavourite ? (
            <PiStarFill size={16} className="text-primary-600 dark:text-primary-400" />
          ) : (
            <PiStar size={16} className="text-grey-400" />
          )}
        </button>
        {menu}
      </div>
    </div>
  );
});
