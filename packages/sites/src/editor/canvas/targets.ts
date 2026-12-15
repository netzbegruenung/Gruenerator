import {
  type SiteBlock,
  siteBlocksOf,
  type SiteDraft,
  type SiteImageFocus,
} from '@gruenerator/contracts';

import { type SiteDraftActions } from '../../draft/SiteDraftContext';
import { type EditorSelection } from '../../stores/editorStore';

export interface ImageValue {
  url: string;
  focus: SiteImageFocus | null;
}

/** One image of the draft, addressed by the `data-field` path the page renders for it. */
export interface ImageTarget {
  path: string;
  /** Shape of the image on the page, for the upload area. */
  aspectRatio: string;
  read(draft: SiteDraft): ImageValue;
  write(
    actions: SiteDraftActions,
    draft: SiteDraft,
    patch: { url?: string; focus?: SiteImageFocus | null }
  ): void;
}

const findBlock = (draft: SiteDraft, id: string): SiteBlock | undefined =>
  siteBlocksOf(draft.pages).find((block) => block.id === id);

const PORTRAIT: ImageTarget = {
  path: 'profile_image',
  aspectRatio: '4/5',
  read: (d) => ({ url: d.profile_image, focus: d.profileImageFocus ?? null }),
  write: (a, _d, p) => {
    if (p.url !== undefined) a.setField('profile_image', p.url);
    if (p.focus !== undefined) a.setField('profileImageFocus', p.focus);
  },
};

/**
 * Per-block generation, bumped whenever the background photo is removed — through any editing
 * path (form, sidebar, toolbar). An upload that started before the removal must not resurrect
 * the photo when it completes late, so its result is dropped. Module-level on purpose: the
 * canvas form and the sidebar form are separate component instances of the same block.
 */
const removalGeneration = new Map<string, number>();

/** The block's current removal generation. */
export function backgroundRemovalGeneration(blockId: string): number {
  return removalGeneration.get(blockId) ?? 0;
}

/** Whether an upload result captured at `generationAtStart` is stale (a removal happened since). */
export function isStaleBackgroundUpload(blockId: string, generationAtStart: number): boolean {
  return backgroundRemovalGeneration(blockId) !== generationAtStart;
}

/**
 * A photo-or-colour block's background image as an image target. `write` drops the old crop when
 * the photo changes or is removed (undo restores both together in one transaction), and a
 * removal bumps the removal generation so late upload results can be told apart.
 */
function photoBackground(
  blockId: string,
  path: string,
  read: (block: SiteBlock | undefined) => { url: string; focus: SiteImageFocus | null },
  write: (
    a: SiteDraftActions,
    blockId: string,
    patch: { url?: string; focus?: SiteImageFocus | null }
  ) => void
): ImageTarget {
  return {
    path,
    aspectRatio: '16/9',
    read: (d) => read(findBlock(d, blockId)),
    write: (a, d, p) => {
      const block = findBlock(d, blockId);
      const current = read(block).url;
      // A new or removed photo drops the old crop; undo restores both together (one transaction).
      const urlChanged = p.url !== undefined && p.url !== current;
      if (p.url === '') removalGeneration.set(blockId, backgroundRemovalGeneration(blockId) + 1);
      write(a, blockId, {
        ...p,
        ...(urlChanged && p.focus === undefined ? { focus: null } : {}),
      });
    },
  };
}

/** The Hero-Bild banner's photo. */
export function bannerImage(blockId: string): ImageTarget {
  return photoBackground(
    blockId,
    `blocks.${blockId}.imageUrl`,
    (block) =>
      block?.type === 'heroImage'
        ? { url: block.imageUrl, focus: block.imageFocus ?? null }
        : { url: '', focus: null },
    (a, id, p) =>
      a.setBlockField(id, 'heroImage', {
        ...(p.url !== undefined ? { imageUrl: p.url } : {}),
        ...(p.focus !== undefined ? { imageFocus: p.focus } : {}),
      })
  );
}

/** The contact block's background photo. */
export function contactImage(blockId: string): ImageTarget {
  return photoBackground(
    blockId,
    `blocks.${blockId}.backgroundImageUrl`,
    (block) =>
      block?.type === 'contact'
        ? { url: block.backgroundImageUrl, focus: block.backgroundFocus ?? null }
        : { url: '', focus: null },
    (a, id, p) =>
      a.setBlockField(id, 'contact', {
        ...(p.url !== undefined ? { backgroundImageUrl: p.url } : {}),
        ...(p.focus !== undefined ? { backgroundFocus: p.focus } : {}),
      })
  );
}

function textImage(blockId: string): ImageTarget {
  return {
    path: `blocks.${blockId}.imageUrl`,
    aspectRatio: '4/3',
    read: (d) => {
      const block = findBlock(d, blockId);
      return block?.type === 'text'
        ? { url: block.imageUrl ?? '', focus: block.imageFocus ?? null }
        : { url: '', focus: null };
    },
    write: (a, _d, p) =>
      a.setBlockField(blockId, 'text', {
        ...(p.url !== undefined ? { imageUrl: p.url === '' ? null : p.url } : {}),
        ...(p.focus !== undefined ? { imageFocus: p.focus } : {}),
      }),
  };
}

function cardImage(blockId: string, itemId: string, type: 'themes' | 'actions'): ImageTarget {
  return {
    path: `blocks.${blockId}.items.${itemId}.imageUrl`,
    aspectRatio: type === 'themes' ? '16/10' : '4/5',
    read: (d) => {
      const block = findBlock(d, blockId);
      const item =
        block && 'items' in block ? block.items.find((entry) => entry.id === itemId) : undefined;
      return item && 'imageUrl' in item
        ? { url: item.imageUrl, focus: item.imageFocus ?? null }
        : { url: '', focus: null };
    },
    write: (a, _d, p) =>
      a.updateItem(blockId, itemId, {
        ...(p.url !== undefined ? { imageUrl: p.url } : {}),
        ...(p.focus !== undefined ? { imageFocus: p.focus } : {}),
      }),
  };
}

/** The image the toolbar's image button edits: the clicked card's, else the block's own. */
export function imageTarget(selection: EditorSelection, draft: SiteDraft): ImageTarget | null {
  const block = findBlock(draft, selection.blockId);
  switch (block?.type) {
    case 'hero':
      return PORTRAIT;
    case 'heroImage':
      return bannerImage(block.id);
    case 'contact':
      return contactImage(block.id);
    case 'text':
      return textImage(block.id);
    case 'themes':
    case 'actions':
      return selection.itemId !== null ? cardImage(block.id, selection.itemId, block.type) : null;
    default:
      return null;
  }
}
