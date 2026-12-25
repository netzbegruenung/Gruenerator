import { useCollaborators } from '@gruenerator/collab';
import {
  FloatingEditorHeader,
  FloatingPill,
  PillButton,
  PillMenuContent,
  PillMenuItem,
  PillMenuSeparator,
  PillTitle,
} from '@gruenerator/shared/components/EditorChrome';
import {
  DropdownMenu,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  useIsMobile,
  useAnnouncement,
} from '@gruenerator/ui';
import { Fragment, memo, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FiActivity, FiArrowLeft, FiCheck, FiColumns, FiShare2 } from 'react-icons/fi';
import { PiStar, PiStarFill } from 'react-icons/pi';

import { CollaboratorAvatars } from '../../../components/editor/CollaboratorAvatars';
import { useHostAwareBack } from '../../../hooks/useHostAwareBack';
import useSidebarFavouritesStore, { useIsFavourite } from '../../../stores/sidebarFavouritesStore';
import { isEmbedded } from '../../../utils/platform';

import { type BoardActionId, type BoardActionsOptions, useBoardActions } from './useBoardActions';

import type { HocuspocusProvider } from '@hocuspocus/provider';

import { startTabLink } from '@/utils/startpage';

interface BoardInlineHeaderProps extends Omit<
  BoardActionsOptions,
  'isFavourite' | 'onToggleFavourite'
> {
  isConnected: boolean;
  isSynced: boolean;
  provider: HocuspocusProvider | null;
  /** Whiteboard: the pills float over the endless surface instead of sitting above it. */
  floating?: boolean;
  /**
   * Embedded in another page: search, filter and one menu move into this element
   * of its title row (null until it is mounted); people and the way back are that page's.
   */
  toolsSlot?: HTMLElement | null;
  /** Title-menu entries of the board's views (kanban boards): switch, add, fields. */
  viewMenu?: (entriesOnly: boolean) => ReactNode;
  /** First in the tools pill: search and filter of the open view. */
  viewTools?: ReactNode;
}

/**
 * The board's header in the editor-chrome pills (as in Docs): title with its
 * menu, tools, people and „Teilen“. Kanban keeps it in the page flow, because
 * the columns scroll sideways under anything floating; the whiteboard floats it.
 */
export const BoardInlineHeader = memo(function BoardInlineHeader({
  isConnected,
  isSynced,
  provider,
  floating,
  toolsSlot,
  viewMenu,
  viewTools,
  ...options
}: BoardInlineHeaderProps) {
  const { boardId, title, readOnly, onRename } = options;
  const handleBack = useHostAwareBack(startTabLink('arbeiten'));
  const collaborators = useCollaborators(provider);
  const isFavourite = useIsFavourite(boardId);
  const toggleFavourite = useSidebarFavouritesStore((s) => s.toggleFavourite);
  const isMobile = useIsMobile();
  const status = !isConnected ? 'Offline' : !isSynced ? 'Speichert …' : null;
  useAnnouncement(status ?? '');

  const { actions, dialogs, nativeBar } = useBoardActions({
    ...options,
    isFavourite,
    onToggleFavourite: () => toggleFavourite(boardId),
  });

  // The app draws the bar natively; the dialogs stay for its menu.
  // In the app the title menu is native and flat; what needs a web menu — the
  // views, search and filter — sits in one pill above the board instead.
  if (nativeBar) {
    if (!viewTools && !viewMenu) return dialogs;
    return (
      <>
        {dialogs}
        <FloatingEditorHeader
          inline
          end={
            <FloatingPill>
              {viewTools}
              {viewMenu && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <PillButton aria-label="Ansicht">
                      <FiColumns />
                    </PillButton>
                  </DropdownMenuTrigger>
                  <PillMenuContent>{viewMenu(true)}</PillMenuContent>
                </DropdownMenu>
              )}
            </FloatingPill>
          }
        />
      </>
    );
  }

  const exportJson = actions['export-deck-json'];
  const exportCsv = actions['export-deck-csv'];

  // On a phone only search and filter stay in the tools pill; activity and the
  // star move into the title menu.
  const embedded = toolsSlot !== undefined;
  const toolsInMenu = isMobile || embedded;

  const item = (id: BoardActionId, className?: string) => {
    const action = actions[id];
    if (!action) return null;
    return (
      <PillMenuItem key={id} onSelect={action.run} className={className}>
        {action.label}
        {action.checked && <FiCheck className="ml-auto" />}
      </PillMenuItem>
    );
  };

  // Text only, three groups under „Umbenennen / Duplizieren / Beschreibung“:
  // how you see the board, what leaves it, and its end. On the right only a
  // checkmark (on) or a chevron (submenu) — the one column worth reading.
  const leadingItems = item('description');

  const groups: ReactNode[] = [
    <>
      {viewMenu?.(false)}
      {exportJson && exportCsv && (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className="ec-menu-item">Exportieren</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="ec-menu">
            <PillMenuItem onSelect={exportJson.run}>Als Deck-JSON</PillMenuItem>
            <PillMenuItem onSelect={exportCsv.run}>Als CSV</PillMenuItem>
            {actions.print && (
              <>
                <PillMenuSeparator />
                <PillMenuItem onSelect={actions.print.run}>{actions.print.label}</PillMenuItem>
              </>
            )}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )}
      {item('watch')}
      {toolsInMenu && item('activity')}
      {toolsInMenu && actions.favourite && (
        <PillMenuItem onSelect={actions.favourite.run}>
          Favorit
          {isFavourite && <FiCheck className="ml-auto" />}
        </PillMenuItem>
      )}
    </>,
    actions.archive || actions.delete ? (
      <>
        {item('archive')}
        {item('delete', 'ec-menu-item--danger')}
      </>
    ) : null,
  ];
  const titleMenuItems = groups.filter(Boolean).map((group, i) => (
    <Fragment key={i}>
      {i > 0 && <PillMenuSeparator />}
      {group}
    </Fragment>
  ));

  if (embedded) {
    return (
      <>
        {dialogs}
        {toolsSlot &&
          createPortal(
            <>
              {(status || readOnly) && (
                <span className="px-2 text-sm text-muted-foreground max-md:sr-only">
                  {status ?? 'Nur Ansicht'}
                </span>
              )}
              {viewTools}
              <PillTitle
                iconOnly
                title={title}
                editable={!readOnly}
                onTitleChange={onRename}
                onDuplicate={actions.duplicate?.run}
                menuLabel="Board-Menü"
                inputLabel="Board-Name"
                leadingItems={
                  <>
                    {leadingItems}
                    {item('share')}
                  </>
                }
                extraItems={titleMenuItems}
              />
            </>,
            toolsSlot
          )}
      </>
    );
  }

  const hasTools = viewTools || (!toolsInMenu && (actions.activity || actions.favourite));

  return (
    <>
      {dialogs}
      <FloatingEditorHeader
        inline={!floating}
        start={
          <>
            <FloatingPill className="min-w-0">
              {(isMobile || isEmbedded()) && (
                <PillButton aria-label="Zurück zur Board-Liste" onClick={handleBack}>
                  <FiArrowLeft />
                </PillButton>
              )}
              <PillTitle
                title={title}
                editable={!readOnly}
                onTitleChange={onRename}
                onDuplicate={actions.duplicate?.run}
                menuLabel="Board-Menü"
                inputLabel="Board-Name"
                leadingItems={leadingItems}
                extraItems={titleMenuItems}
              />
            </FloatingPill>
            {status && <span className="ec-status max-md:hidden">{status}</span>}
          </>
        }
        end={
          <>
            {hasTools && (
              <FloatingPill>
                {viewTools}
                {!toolsInMenu && actions.activity && (
                  <PillButton aria-label="Aktivität anzeigen" onClick={actions.activity.run}>
                    <FiActivity />
                  </PillButton>
                )}
                {!toolsInMenu && actions.favourite && (
                  <PillButton
                    aria-label={actions.favourite.label}
                    aria-pressed={isFavourite}
                    onClick={actions.favourite.run}
                  >
                    {isFavourite ? (
                      <PiStarFill className="text-primary-600 dark:text-primary-400" />
                    ) : (
                      <PiStar />
                    )}
                  </PillButton>
                )}
              </FloatingPill>
            )}
            <FloatingPill className="ec-pill--people max-md:shrink-0">
              {readOnly && (
                <span className="px-2 text-sm text-grey-600 dark:text-grey-400">Nur Ansicht</span>
              )}
              <CollaboratorAvatars collaborators={collaborators} />
              {actions.share &&
                (isMobile ? (
                  <PillButton aria-label="Teilen" onClick={actions.share.run}>
                    <FiShare2 />
                  </PillButton>
                ) : (
                  <PillButton variant="primary" onClick={actions.share.run}>
                    Teilen
                  </PillButton>
                ))}
            </FloatingPill>
          </>
        }
      />
    </>
  );
});
