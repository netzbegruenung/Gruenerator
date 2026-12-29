import {
  siteBlocksOf,
  siteBlockSpec,
  type SiteBlockType,
  type SiteCardType,
} from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@gruenerator/ui';
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import {
  FiArrowDown,
  FiArrowLeft,
  FiArrowRight,
  FiArrowUp,
  FiCopy,
  FiEye,
  FiEyeOff,
  FiImage,
  FiMenu,
  FiSliders,
  FiTrash2,
  FiXCircle,
} from 'react-icons/fi';

import { ImageMenuItems } from '../../components/editor/common/ImageMenuItems';
import { useSiteImagePicker } from '../../components/media/useSiteImagePicker';
import { useDraft, useDraftActions, useDraftReader } from '../../draft/SiteDraftContext';
import { useEditorStore, type CanvasMenu, type EditorSelection } from '../../stores/editorStore';
import { SITE_BLOCK_UI } from '../blockUi';
import { GLASS_MENU } from '../floating/glass';
import { HeroLookSubmenu } from '../hero/HeroLookItems';

import { frameOffset } from './frameOffset';
import { SelectionForm } from './SelectionForm';
import { imageTarget, type ImageTarget } from './targets';
import { useBlockCommands } from './useBlockCommands';
import { isListType, useCardCommands } from './useCardCommands';

/** A dialog the form opens (the image picker) or a menu in it keeps the popover open. */
const keepOpenFor = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest('[role="dialog"], [role="menu"], [role="alertdialog"]') !== null;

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

/** A group's name over its entries: what the entries below act on. */
function MenuGroup({ label, children }: { label: string; children: ReactNode }) {
  const labelId = useId();
  return (
    <DropdownMenuGroup aria-labelledby={labelId}>
      <DropdownMenuLabel
        id={labelId}
        className="px-2 pt-1.5 pb-1 text-xs font-semibold text-grey-500 dark:text-grey-400"
      >
        {label}
      </DropdownMenuLabel>
      {children}
    </DropdownMenuGroup>
  );
}

/**
 * What a click on an image or a right-click opened, at the pointer, from the narrowest thing to
 * the widest: the image, the card it sits on, the block. Deleting the block comes last. A click
 * on a banner or contact picture opens their full form in a popover at the picture instead.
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
    // A new point (another right-click while the menu is open: the frame's pointerdown never
    // reaches Radix's outside-click check) is a new menu, measured there.
    <PointerMenu key={`${menu.x}:${menu.y}`} doc={doc} menu={menu}>
      <SelectionItems selection={selection} type={type} image={target} block={menu.block} />
    </PointerMenu>
  );
}

/**
 * The entries for a selection, from the narrowest thing to the widest: the image, the card it
 * sits on, the block. With `more`, what the phone's block tools do not show themselves.
 */
export function SelectionItems({
  selection,
  type,
  image,
  block = true,
  more = false,
}: {
  selection: EditorSelection;
  type: SiteBlockType;
  image: ImageTarget | null;
  /** False on a plain click on an image: only the image's entries. */
  block?: boolean;
  more?: boolean;
}) {
  const card = block && isListType(type) && selection.itemId !== null ? type : null;
  const ownForm = hasOwnImageForm(type);
  return (
    <>
      {image && (
        <MenuGroup label={ownForm ? 'Hintergrund' : 'Bild'}>
          {ownForm ? <OwnFormImageItem /> : <ImageItems target={image} />}
        </MenuGroup>
      )}
      {card && (
        <>
          {image && <DropdownMenuSeparator />}
          <CardItems selection={selection} type={card} />
        </>
      )}
      {block && (
        <>
          {(image || card) && <DropdownMenuSeparator />}
          <BlockItems blockId={selection.blockId} type={type} more={more} />
        </>
      )}
    </>
  );
}

/** A right-click on the site's header: its menu is set in the settings („Menü“). */
export function HeaderMenuAt({ doc, menu }: { doc: Document; menu: CanvasMenu }) {
  const focusPath = useEditorStore((s) => s.focusPath);
  return (
    <PointerMenu key={`${menu.x}:${menu.y}`} doc={doc} menu={menu}>
      <MenuGroup label="Seitenkopf">
        <DropdownMenuItem onSelect={() => focusPath('settings', 'nav')}>
          <FiMenu aria-hidden="true" />
          Menü bearbeiten…
        </DropdownMenuItem>
      </MenuGroup>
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
  children: ReactNode;
}) {
  const close = useEditorStore((s) => s.closeCanvasMenu);
  // Measured once per point (keyed by it): the menu closes on the frame's scroll.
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
        className={cn('min-w-60', GLASS_MENU)}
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
      subClassName={GLASS_MENU}
    />
  );
}

/** Banner and contact background on a right-click: photo or colour, in the panel beside the page. */
function OwnFormImageItem() {
  const openElementPanel = useEditorStore((s) => s.openElementPanel);
  return (
    <DropdownMenuItem onSelect={() => openElementPanel('image')}>
      <FiImage aria-hidden="true" />
      Hintergrund ändern…
    </DropdownMenuItem>
  );
}

/** The card under the pointer: move it within its list, or take it out. */
function CardItems({ selection, type }: { selection: EditorSelection; type: SiteCardType }) {
  const { noun, vertical, index, previous, next, remove } = useCardCommands(selection, type);
  return (
    <MenuGroup label={`${noun} ${index + 1}`}>
      <DropdownMenuItem disabled={previous.disabled} onSelect={previous.run}>
        {vertical ? <FiArrowUp aria-hidden="true" /> : <FiArrowLeft aria-hidden="true" />}
        {vertical ? 'Nach oben' : 'Nach links'}
      </DropdownMenuItem>
      <DropdownMenuItem disabled={next.disabled} onSelect={next.run}>
        {vertical ? <FiArrowDown aria-hidden="true" /> : <FiArrowRight aria-hidden="true" />}
        {vertical ? 'Nach unten' : 'Nach rechts'}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={remove.run}>
        <FiXCircle aria-hidden="true" />
        {noun} entfernen
      </DropdownMenuItem>
    </MenuGroup>
  );
}

function BlockItems({
  blockId,
  type,
  more,
}: {
  blockId: string;
  type: SiteBlockType;
  more: boolean;
}) {
  const openElementPanel = useEditorStore((s) => s.openElementPanel);
  const commands = useBlockCommands(blockId, type);
  const label = SITE_BLOCK_UI[type].label;
  return (
    <>
      <MenuGroup label={label}>
        {!more && (
          <DropdownMenuItem onSelect={() => openElementPanel('details')}>
            <FiSliders aria-hidden="true" />
            {label} bearbeiten…
          </DropdownMenuItem>
        )}
        {type === 'hero' && <HeroLookSubmenu blockId={blockId} subClassName={GLASS_MENU} />}
        {!siteBlockSpec(type).pinned && (
          <>
            {!more && (
              <>
                <DropdownMenuItem disabled={commands.up.disabled} onSelect={commands.up.run}>
                  <FiArrowUp aria-hidden="true" />
                  Nach oben
                </DropdownMenuItem>
                <DropdownMenuItem disabled={commands.down.disabled} onSelect={commands.down.run}>
                  <FiArrowDown aria-hidden="true" />
                  Nach unten
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuItem disabled={commands.copy.disabled} onSelect={commands.copy.run}>
              <FiCopy aria-hidden="true" />
              Duplizieren
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={commands.hide.run}>
              {commands.hidden ? <FiEye aria-hidden="true" /> : <FiEyeOff aria-hidden="true" />}
              {commands.hidden ? 'Einblenden' : 'Ausblenden'}
            </DropdownMenuItem>
          </>
        )}
      </MenuGroup>
      {!siteBlockSpec(type).pinned && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={commands.remove.run}>
            <FiTrash2 aria-hidden="true" />
            Baustein löschen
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
