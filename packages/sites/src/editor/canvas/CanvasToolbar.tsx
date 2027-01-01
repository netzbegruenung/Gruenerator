import {
  siteBlocksOf,
  siteBlockSpec,
  type SiteBlockType,
  type SiteCardType,
} from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { type ReactNode } from 'react';
import {
  FiArrowDown,
  FiArrowLeft,
  FiArrowRight,
  FiArrowUp,
  FiCopy,
  FiEye,
  FiEyeOff,
  FiImage,
  FiLayout,
  FiMoreHorizontal,
  FiPlus,
  FiSliders,
  FiTrash2,
} from 'react-icons/fi';

import { useDraft, useDraftReader } from '../../draft/SiteDraftContext';
import { useEditorStore, type EditorSelection } from '../../stores/editorStore';
import { SITE_BLOCK_UI } from '../blockUi';
import { HeroLookRadioItems } from '../hero/HeroLookItems';

import { imageTarget } from './targets';
import { type AnchorRect } from './useAnchorRect';
import { useBlockCommands } from './useBlockCommands';
import { CARDS, isListType, useCardCommands } from './useCardCommands';

const TOOLBAR_HEIGHT = 44;
/** Rough width of the widest toolbar, to keep it on the canvas. */
const TOOLBAR_WIDTH = 520;
/** The element panel's width (400px) plus its margin. */
const PANEL_SPACE = 432;
const GAP = 8;

function ToolButton({
  label,
  onClick,
  pressed,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  pressed?: boolean;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      aria-label={label}
      title={label}
      className={cn('h-8 gap-1.5 px-2', pressed && 'bg-primary-50 dark:bg-primary-950')}
    >
      {children}
    </Button>
  );
}

function CardTools({ selection, type }: { selection: EditorSelection; type: SiteCardType }) {
  const { noun, vertical, index, previous, next, remove, add } = useCardCommands(selection, type);
  return (
    <>
      {index !== -1 && (
        <>
          <ToolButton
            label={`${noun} ${vertical ? 'nach oben' : 'nach links'}`}
            onClick={previous.run}
            disabled={previous.disabled}
          >
            {vertical ? <FiArrowUp aria-hidden="true" /> : <FiArrowLeft aria-hidden="true" />}
          </ToolButton>
          <ToolButton
            label={`${noun} ${vertical ? 'nach unten' : 'nach rechts'}`}
            onClick={next.run}
            disabled={next.disabled}
          >
            {vertical ? <FiArrowDown aria-hidden="true" /> : <FiArrowRight aria-hidden="true" />}
          </ToolButton>
          <ToolButton label={`${noun} entfernen`} onClick={remove.run}>
            <FiTrash2 aria-hidden="true" />
          </ToolButton>
        </>
      )}
      <ToolButton label={`${noun} hinzufügen`} onClick={add.run} disabled={add.disabled}>
        <FiPlus aria-hidden="true" />
        <span className="hidden sm:inline">{noun}</span>
      </ToolButton>
    </>
  );
}

/** The head's look (Porträt, Vollbild, Karte) as a menu off the toolbar. */
function HeroLookTool({ blockId }: { blockId: string }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Aussehen"
          title="Aussehen"
          className="h-8 gap-1.5 px-2"
        >
          <FiLayout aria-hidden="true" />
          <span className="hidden sm:inline">Aussehen</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6} className="min-w-40">
        <HeroLookRadioItems blockId={blockId} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Move, copy, hide and delete for any block but the profile, which is pinned on top. */
function BlockTools({
  blockId,
  type,
  label,
}: {
  blockId: string;
  type: SiteBlockType;
  label: string;
}) {
  const commands = useBlockCommands(blockId, type);
  const { hidden } = commands;

  return (
    <>
      <ToolButton
        label={`${label} nach oben`}
        onClick={commands.up.run}
        disabled={commands.up.disabled}
      >
        <FiArrowUp aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label={`${label} nach unten`}
        onClick={commands.down.run}
        disabled={commands.down.disabled}
      >
        <FiArrowDown aria-hidden="true" />
      </ToolButton>
      <ToolButton
        label={`${label} duplizieren`}
        onClick={commands.copy.run}
        disabled={commands.copy.disabled}
      >
        <FiCopy aria-hidden="true" />
      </ToolButton>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Mehr zu: ${label}`}
            title="Mehr"
            className="h-8 px-2"
          >
            <FiMoreHorizontal aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={6}>
          <DropdownMenuItem onSelect={commands.hide.run}>
            {hidden ? <FiEye aria-hidden="true" /> : <FiEyeOff aria-hidden="true" />}
            {hidden ? 'Einblenden' : 'Ausblenden'}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={commands.remove.run}>
            <FiTrash2 aria-hidden="true" />
            Löschen
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

/**
 * The floating toolbar over the selected part of the page. Text is edited in place; everything
 * else about the selection (image, cards, links, visibility) starts here.
 */
export function CanvasToolbar({
  selection,
  anchor,
  canvasWidth,
  canvasHeight,
}: {
  selection: EditorSelection;
  anchor: AnchorRect;
  canvasWidth: number;
  canvasHeight: number;
}) {
  const panel = useEditorStore((s) => s.elementPanel);
  const openElementPanel = useEditorStore((s) => s.openElementPanel);
  const readDraft = useDraftReader();
  const type = useDraft(
    (d) => siteBlocksOf(d.pages).find((block) => block.id === selection.blockId)?.type ?? null
  );
  const itemIndex = useDraft((d) => {
    const block = siteBlocksOf(d.pages).find((entry) => entry.id === selection.blockId);
    return block && 'items' in block && selection.itemId !== null
      ? block.items.findIndex((item) => item.id === selection.itemId)
      : -1;
  });
  if (!type) return null;
  const image = imageTarget(selection, readDraft());
  const blockLabel = SITE_BLOCK_UI[type].label;
  const label =
    isListType(type) && itemIndex !== -1 ? `${CARDS[type].noun} ${itemIndex + 1}` : blockLabel;

  // Above the anchor where there is room, else just inside its top edge; never off the canvas,
  // and never under the editor's top bar, which lies over the canvas (see `style`).
  const top = Math.min(
    Math.max(GAP, anchor.top - TOOLBAR_HEIGHT - GAP),
    Math.max(GAP, canvasHeight - TOOLBAR_HEIGHT - GAP)
  );
  // An open panel sits at the right edge (from `sm` up); keep the toolbar clear of it.
  const reserved = panel && canvasWidth >= 640 ? PANEL_SPACE : 0;
  const left = Math.min(
    Math.max(GAP, anchor.left),
    Math.max(GAP, canvasWidth - reserved - TOOLBAR_WIDTH)
  );

  const toggle = (next: 'details' | 'image') => openElementPanel(panel === next ? null : next);

  return (
    <div
      role="toolbar"
      aria-label={`Werkzeuge: ${label}`}
      style={{ top: `max(${top}px, calc(var(--editor-topbar-height, 0px) + ${GAP}px))`, left }}
      className="absolute z-20 flex max-w-[calc(100%-1rem)] items-center gap-0.5 overflow-x-auto rounded-lg border border-grey-200 bg-background-pure p-1 shadow-[0_4px_16px_rgba(0,0,0,0.12)] dark:border-grey-700"
    >
      {image && (
        <ToolButton label="Bild ändern" onClick={() => toggle('image')} pressed={panel === 'image'}>
          <FiImage aria-hidden="true" />
          <span className="hidden sm:inline">Bild</span>
        </ToolButton>
      )}
      {type === 'hero' && <HeroLookTool blockId={selection.blockId} />}
      {isListType(type) && <CardTools selection={selection} type={type} />}
      <ToolButton
        label={`${blockLabel} bearbeiten`}
        onClick={() => toggle('details')}
        pressed={panel === 'details'}
      >
        <FiSliders aria-hidden="true" />
        <span className="hidden sm:inline">Bearbeiten</span>
      </ToolButton>
      {!siteBlockSpec(type).pinned && (
        <BlockTools blockId={selection.blockId} type={type} label={blockLabel} />
      )}
    </div>
  );
}
