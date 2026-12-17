import { siteBlocksOf } from '@gruenerator/contracts';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@gruenerator/ui';
import { useEffect, useMemo, useState } from 'react';

import { ImageMenuItems } from '../../components/editor/common/ImageMenuItems';
import { useSiteImagePicker } from '../../components/media/siteImagePicker';
import { useDraft, useDraftActions, useDraftReader } from '../../draft/SiteDraftContext';
import { useEditorStore, type EditorSelection } from '../../stores/editorStore';

import { SelectionForm } from './SelectionForm';
import { imageTarget, type ImageTarget } from './targets';

/** A dialog the form opens (the image picker) or a menu in it keeps the popover open. */
const keepOpenFor = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest('[role="dialog"], [role="menu"], [role="alertdialog"]') !== null;

/** The image's box in this window: it sits in the preview frame, so the frame's offset counts. */
function boxInWindow(image: Element): DOMRect {
  const frame = image.ownerDocument.defaultView?.frameElement?.getBoundingClientRect();
  const box = image.getBoundingClientRect();
  return new DOMRect(
    (frame?.left ?? 0) + box.left,
    (frame?.top ?? 0) + box.top,
    box.width,
    box.height
  );
}

/** A scroll in the frame closes what is open at an image: it cannot follow the frame. */
function useCloseOnFrameScroll(image: Element) {
  const close = useEditorStore((s) => s.closeImagePopover);
  const view = image.ownerDocument.defaultView;
  useEffect(() => {
    if (!view) return;
    view.addEventListener('scroll', close, { passive: true });
    return () => view.removeEventListener('scroll', close);
  }, [view, close]);
}

/**
 * The image under a click, edited in place. Mostly its menu right away — change, remove,
 * position — at the image. Banner and contact background also offer a colour instead and ask
 * before removing; they keep their full form, in a popover at the image.
 */
export function ImageAtCanvas({
  image,
  selection,
}: {
  image: Element;
  selection: EditorSelection;
}) {
  const ownForm = useDraft((d) => {
    const type = siteBlocksOf(d.pages).find((block) => block.id === selection.blockId)?.type;
    return type === 'contact' || type === 'heroImage';
  });
  const readDraft = useDraftReader();
  const target = imageTarget(selection, readDraft());
  if (!target) return null;
  return ownForm ? (
    <ImagePopover image={image} selection={selection} />
  ) : (
    <ImageMenu image={image} target={target} />
  );
}

function ImageMenu({ image, target }: { image: Element; target: ImageTarget }) {
  const close = useEditorStore((s) => s.closeImagePopover);
  const value = useDraft((d) => target.read(d));
  const actions = useDraftActions();
  const readDraft = useDraftReader();
  const pickImage = useSiteImagePicker();
  // Measured once: the menu closes on the frame's scroll, so the box cannot go stale.
  const [box] = useState(() => boxInWindow(image));
  useCloseOnFrameScroll(image);
  const write = (patch: Parameters<ImageTarget['write']>[2]) =>
    target.write(actions, readDraft(), patch);
  return (
    <DropdownMenu open modal={false} onOpenChange={(open) => !open && close()}>
      <DropdownMenuTrigger asChild>
        <span
          aria-hidden="true"
          className="pointer-events-none fixed"
          style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="bottom"
        align="start"
        sideOffset={-Math.min(box.height, 48)}
        alignOffset={12}
        collisionPadding={{ top: 76, right: 12, bottom: 12, left: 12 }}
        aria-label="Bild"
        className="min-w-56"
      >
        <ImageMenuItems
          onPick={() => pickImage((url) => write({ url }))}
          onRemove={() => write({ url: '' })}
          focus={{ value: value.focus, onChange: (focus) => write({ focus }) }}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Banner and contact background: their full form (picture or colour) in a popover. */
function ImagePopover({ image, selection }: { image: Element; selection: EditorSelection }) {
  const close = useEditorStore((s) => s.closeImagePopover);
  const anchor = useMemo(
    () => ({ current: { getBoundingClientRect: () => boxInWindow(image) } }),
    [image]
  );
  useCloseOnFrameScroll(image);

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
