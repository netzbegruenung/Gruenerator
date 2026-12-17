import { siteBlocksOf, siteBlockSpec, type SiteBlockType } from '@gruenerator/contracts';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@gruenerator/ui';
import { useEffect, useMemo, useState } from 'react';
import {
  FiArrowDown,
  FiArrowUp,
  FiCopy,
  FiEye,
  FiEyeOff,
  FiSliders,
  FiTrash2,
} from 'react-icons/fi';

import { ImageMenuItems } from '../../components/editor/common/ImageMenuItems';
import { useSiteImagePicker } from '../../components/media/siteImagePicker';
import { useDraft, useDraftActions, useDraftReader } from '../../draft/SiteDraftContext';
import { useEditorStore, type CanvasMenu, type EditorSelection } from '../../stores/editorStore';
import { SITE_BLOCK_UI } from '../blockUi';
import { HeroLookSubmenu } from '../hero/HeroLookItems';

import { SelectionForm } from './SelectionForm';
import { imageTarget, type ImageTarget } from './targets';
import { useBlockCommands } from './useBlockCommands';

/** A dialog the form opens (the image picker) or a menu in it keeps the popover open. */
const keepOpenFor = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest('[role="dialog"], [role="menu"], [role="alertdialog"]') !== null;

/** The frame's offset in this window: what the canvas reports is in the preview frame. */
function frameOffset(doc: Document): { left: number; top: number } {
  const frame = doc.defaultView?.frameElement?.getBoundingClientRect();
  return { left: frame?.left ?? 0, top: frame?.top ?? 0 };
}

/** A scroll in the frame closes what is open on the canvas: it cannot follow the frame. */
function useCloseOnFrameScroll(doc: Document) {
  const close = useEditorStore((s) => s.closeCanvasMenu);
  const view = doc.defaultView;
  useEffect(() => {
    if (!view) return;
    view.addEventListener('scroll', close, { passive: true });
    return () => view.removeEventListener('scroll', close);
  }, [view, close]);
}

/** Banner and contact background also offer a colour and ask before removing: their own form. */
const hasOwnImageForm = (type: SiteBlockType) => type === 'contact' || type === 'heroImage';

/**
 * What a click on an image or a right-click opened, at the pointer: the image's menu (change,
 * remove, position), and on a right-click the block's commands below it. A click on a banner or
 * contact picture opens their full form in a popover at the picture instead.
 */
export function CanvasMenuAt({
  doc,
  menu,
  selection,
}: {
  doc: Document;
  menu: CanvasMenu;
  selection: EditorSelection;
}) {
  const type = useDraft(
    (d) => siteBlocksOf(d.pages).find((block) => block.id === selection.blockId)?.type ?? null
  );
  const readDraft = useDraftReader();
  if (!type) return null;
  const ownForm = hasOwnImageForm(type);
  if (menu.image && ownForm && !menu.block) {
    return <ImagePopover image={menu.image} selection={selection} />;
  }
  const target = menu.image ? imageTarget(selection, readDraft()) : null;
  return (
    // A new click opens a new menu: the position is measured once per menu (`PointerMenu`).
    <PointerMenu key={`${menu.x}:${menu.y}`} doc={doc} menu={menu}>
      {target && (ownForm ? <OwnFormImageItem /> : <ImageItems target={target} />)}
      {menu.block && (
        <>
          {target && <DropdownMenuSeparator />}
          <BlockItems blockId={selection.blockId} type={type} />
        </>
      )}
    </PointerMenu>
  );
}

function PointerMenu({
  doc,
  menu,
  children,
}: {
  doc: Document;
  menu: CanvasMenu;
  children: React.ReactNode;
}) {
  const close = useEditorStore((s) => s.closeCanvasMenu);
  // Measured once: the menu closes on the frame's scroll, so the point cannot go stale.
  const [at] = useState(() => {
    const offset = frameOffset(doc);
    return { left: offset.left + menu.x, top: offset.top + menu.y };
  });
  useCloseOnFrameScroll(doc);
  return (
    <DropdownMenu open modal={false} onOpenChange={(open) => !open && close()}>
      <DropdownMenuTrigger asChild>
        <span aria-hidden="true" className="pointer-events-none fixed size-0" style={at} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="bottom"
        align="start"
        sideOffset={4}
        collisionPadding={{ top: 76, right: 12, bottom: 12, left: 12 }}
        className="min-w-56"
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ImageItems({ target }: { target: ImageTarget }) {
  const value = useDraft((d) => target.read(d));
  const actions = useDraftActions();
  const readDraft = useDraftReader();
  const pickImage = useSiteImagePicker();
  const write = (patch: Parameters<ImageTarget['write']>[2]) =>
    target.write(actions, readDraft(), patch);
  return (
    <ImageMenuItems
      onPick={() => pickImage((url) => write({ url }))}
      onRemove={() => write({ url: '' })}
      focus={{ value: value.focus, onChange: (focus) => write({ focus }) }}
    />
  );
}

/** Banner and contact picture on a right-click: their form, in the panel beside the page. */
function OwnFormImageItem() {
  const openElementPanel = useEditorStore((s) => s.openElementPanel);
  return (
    <DropdownMenuItem onSelect={() => openElementPanel('image')}>Bild ändern</DropdownMenuItem>
  );
}

function BlockItems({ blockId, type }: { blockId: string; type: SiteBlockType }) {
  const openElementPanel = useEditorStore((s) => s.openElementPanel);
  const commands = useBlockCommands(blockId, type);
  const label = SITE_BLOCK_UI[type].label;
  return (
    <>
      <DropdownMenuItem onSelect={() => openElementPanel('details')}>
        <FiSliders aria-hidden="true" />
        {label} bearbeiten
      </DropdownMenuItem>
      {type === 'hero' && <HeroLookSubmenu blockId={blockId} />}
      {!siteBlockSpec(type).pinned && (
        <>
          <DropdownMenuItem disabled={commands.up.disabled} onSelect={commands.up.run}>
            <FiArrowUp aria-hidden="true" />
            Nach oben
          </DropdownMenuItem>
          <DropdownMenuItem disabled={commands.down.disabled} onSelect={commands.down.run}>
            <FiArrowDown aria-hidden="true" />
            Nach unten
          </DropdownMenuItem>
          <DropdownMenuItem disabled={commands.copy.disabled} onSelect={commands.copy.run}>
            <FiCopy aria-hidden="true" />
            Doppeln
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={commands.hide.run}>
            {commands.hidden ? <FiEye aria-hidden="true" /> : <FiEyeOff aria-hidden="true" />}
            {commands.hidden ? 'Einblenden' : 'Ausblenden'}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={commands.remove.run}>
            <FiTrash2 aria-hidden="true" />
            Löschen
          </DropdownMenuItem>
        </>
      )}
    </>
  );
}

/** Banner and contact background on a click: their full form (picture or colour) in a popover. */
function ImagePopover({ image, selection }: { image: Element; selection: EditorSelection }) {
  const close = useEditorStore((s) => s.closeCanvasMenu);
  const anchor = useMemo(
    () => ({
      current: {
        getBoundingClientRect: () => {
          const offset = frameOffset(image.ownerDocument);
          const box = image.getBoundingClientRect();
          return new DOMRect(offset.left + box.left, offset.top + box.top, box.width, box.height);
        },
      },
    }),
    [image]
  );
  useCloseOnFrameScroll(image.ownerDocument);

  return (
    <Popover open onOpenChange={(open) => !open && close()}>
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        // Beside the image, so neither it nor the bar above the page covers it.
        side="right"
        align="start"
        sideOffset={12}
        collisionPadding={{ top: 76, right: 12, bottom: 12, left: 12 }}
        aria-label="Bild"
        className="max-h-[min(70vh,560px)] w-[300px] overflow-y-auto rounded-2xl p-3"
        onInteractOutside={(event) => {
          if (keepOpenFor(event.target)) event.preventDefault();
        }}
      >
        <SelectionForm selection={selection} panel="image" />
      </PopoverContent>
    </Popover>
  );
}
