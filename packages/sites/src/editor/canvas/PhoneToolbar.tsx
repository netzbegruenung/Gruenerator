import { siteBlocksOf, siteBlockSpec, type SiteBlockType } from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { type ComponentProps } from 'react';
import { type IconType } from 'react-icons';
import { FiArrowDown, FiArrowUp, FiMoreHorizontal, FiPlus, FiSliders, FiX } from 'react-icons/fi';

import { useDraft, useDraftReader } from '../../draft/SiteDraftContext';
import { useEditorStore, type EditorSelection } from '../../stores/editorStore';
import { SITE_BLOCK_UI } from '../blockUi';
import { GLASS } from '../floating/glass';
import { PHONE_TAB } from '../sidebar/SiteTabBar';

import { SelectionItems } from './CanvasMenu';
import { imageTarget } from './targets';
import { useBlockCommands } from './useBlockCommands';
import { isListType, useCardCommands } from './useCardCommands';

function Tool({
  icon: Icon,
  label,
  className,
  ...button
}: { icon: IconType; label: string } & Omit<ComponentProps<'button'>, 'children'>) {
  return (
    <button
      type="button"
      {...button}
      className={cn(
        PHONE_TAB,
        'min-h-12 text-foreground/80 disabled:cursor-not-allowed disabled:text-grey-400 dark:disabled:text-grey-600',
        className
      )}
    >
      <Icon size={22} aria-hidden="true" />
      <span className="text-[11px] font-semibold whitespace-nowrap">{label}</span>
    </button>
  );
}

function AddCardItem({
  selection,
  type,
}: {
  selection: EditorSelection;
  type: Parameters<typeof useCardCommands>[1];
}) {
  const { noun, add } = useCardCommands(selection, type);
  return (
    <DropdownMenuItem disabled={add.disabled} onSelect={add.run}>
      <FiPlus aria-hidden="true" />
      {noun} hinzufügen
    </DropdownMenuItem>
  );
}

/**
 * The selected block's tools on a phone: named and within thumb reach, in the place of the tab
 * bar (which steps aside, see `SiteSidebarTabs`). What is used less sits behind „Mehr“.
 */
export function PhoneToolbar({ selection }: { selection: EditorSelection }) {
  const type = useDraft(
    (d) => siteBlocksOf(d.pages).find((block) => block.id === selection.blockId)?.type ?? null
  );
  // A form open: its sheet covers this place, and the tab bar docks below it.
  const sheetOpen = useEditorStore((s) => s.sidebarTab !== null || s.elementPanel !== null);
  if (!type || sheetOpen) return null;
  return <Tools selection={selection} type={type} />;
}

function Tools({ selection, type }: { selection: EditorSelection; type: SiteBlockType }) {
  const openElementPanel = useEditorStore((s) => s.openElementPanel);
  const select = useEditorStore((s) => s.select);
  const readDraft = useDraftReader();
  const commands = useBlockCommands(selection.blockId, type);
  const label = SITE_BLOCK_UI[type].label;
  const pinned = siteBlockSpec(type).pinned;
  const image = imageTarget(selection, readDraft());
  return (
    <div
      role="toolbar"
      aria-label={`Werkzeuge: ${label}`}
      data-suppress-feedback-launcher=""
      className={cn(
        'absolute inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))] z-[110] mx-auto flex h-[62px] max-w-[420px] items-stretch gap-0.5 rounded-full p-1',
        GLASS
      )}
    >
      <Tool icon={FiSliders} label="Bearbeiten" onClick={() => openElementPanel('details')} />
      {!pinned && (
        <>
          <Tool
            icon={FiArrowUp}
            label="Hoch"
            onClick={commands.up.run}
            disabled={commands.up.disabled}
          />
          <Tool
            icon={FiArrowDown}
            label="Runter"
            onClick={commands.down.run}
            disabled={commands.down.disabled}
          />
        </>
      )}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Tool icon={FiMoreHorizontal} label="Mehr" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="top"
          align="end"
          sideOffset={12}
          collisionPadding={12}
          className="z-[1110] min-w-60 rounded-2xl p-1.5 [&_[role^=menuitem]]:min-h-11"
        >
          {isListType(type) && <AddCardItem selection={selection} type={type} />}
          <SelectionItems selection={selection} type={type} image={image} more />
        </DropdownMenuContent>
      </DropdownMenu>
      <Tool icon={FiX} label="Fertig" onClick={() => select(null)} />
    </div>
  );
}
