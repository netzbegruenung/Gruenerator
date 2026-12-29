/**
 * Pictures in docs: upload (file picker, paste, drop), the media library / Unsplash picker and
 * the one-time privacy hint. Guests get none of it: the host passes no `uploadImage`.
 */
import { FilePanelExtension } from '@blocknote/core/extensions';
import {
  EmbedTab,
  type FilePanelProps,
  UploadTab,
  useBlockNoteEditor,
  useComponentsContext,
  useDictionary,
} from '@blocknote/react';
import { MAX_FILE_SIZE, SUPPORTED_IMAGE_TYPES } from '@gruenerator/shared/media-library/constants';
import {
  type ImageSource,
  type PickedImage,
  useImagePicker,
} from '@gruenerator/shared/media-library/ui/imagePickerStore';
import { shareTokenFromDownloadUrl } from '@gruenerator/shared/media-library/shareUrl';
import { useState } from 'react';
import { toast } from 'sonner';
import type { EditorView } from 'prosemirror-view';
import type * as Y from 'yjs';

import { getDocUndoManager, type UndoableEditor } from '../../hooks/useDocUndoState';

import { type docsEditorSchema } from './schema';

export type UploadImage = (file: File) => Promise<{ url: string }>;

type DocsEditor = typeof docsEditorSchema.BlockNoteEditor;

const PRIVACY_HINT = 'Wer die Adresse dieses Bildes kennt, kann es ohne Anmeldung ansehen.';
const UPLOAD_FAILED = 'Das Bild ließ sich nicht hochladen.';

/** Once per doc, so the flag lives in the doc; without one, once per editor. */
export function showPrivacyHint(ydoc: Y.Doc | null, shown: { current: boolean }): void {
  const notices = ydoc?.getMap('notices');
  if (shown.current || notices?.get('publicImage')) return;
  shown.current = true;
  notices?.set('publicImage', true);
  toast.info(PRIVACY_HINT, { duration: 10_000 });
}

function refusal(file: File): string | null {
  if (!(SUPPORTED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return 'Hier lassen sich nur Bilder im Format JPEG, PNG, WebP oder GIF hochladen.';
  }
  return file.size > MAX_FILE_SIZE ? 'Das Bild ist größer als 50 MB.' : null;
}

/**
 * BlockNote's `uploadFile`, used by the file panel only: the alt text stays empty instead of
 * becoming the file name. On failure the placeholder the person opened stays for another try.
 */
export function createUploadFile({
  upload,
  onAdded,
}: {
  upload: UploadImage;
  onAdded: () => void;
}) {
  return async (file: File) => {
    try {
      const reason = refusal(file);
      if (reason) throw new Error(reason);
      const { url } = await upload(file);
      onAdded();
      return { props: { url, name: '', credit: '' } };
    } catch (error) {
      toast.error(refusal(file) ?? UPLOAD_FAILED);
      throw error;
    }
  };
}

/** What BlockNote pastes before files: clipboard content carrying any of these is not a file paste. */
const TEXT_TYPES = [
  'vscode-editor-data',
  'blocknote/html',
  'text/markdown',
  'text/html',
  'text/plain',
];

/** The files of a paste or drop that brings nothing but files, else `null`. */
export function filesOnly(data: DataTransfer | null): File[] | null {
  if (!data?.types.includes('Files') || TEXT_TYPES.some((type) => data.types.includes(type))) {
    return null;
  }
  const files = Array.from(data.items, (item) => item.getAsFile()).filter((file) => file !== null);
  return files.length > 0 ? files : null;
}

export interface ImageTarget {
  blockId: string;
  placement: 'before' | 'after';
}

export function cursorTarget(editor: DocsEditor): ImageTarget {
  return { blockId: editor.getTextCursorPosition().block.id, placement: 'after' };
}

/** Before or after the block under the pointer, as BlockNote places dropped files. */
export function dropTarget(view: EditorView, event: DragEvent): ImageTarget | null {
  const hit = view.posAtCoords({ left: event.clientX, top: event.clientY });
  if (!hit) return null;
  const $pos = view.state.doc.resolve(hit.pos);
  let node = $pos.nodeAfter;
  for (let depth = $pos.depth; depth > 0; depth--) {
    if ($pos.node(depth).type.name === 'blockContainer') {
      node = $pos.node(depth);
      break;
    }
  }
  const blockId: unknown = node?.attrs.id;
  if (typeof blockId !== 'string') return null;
  const rect = view.dom
    .querySelector(`.bn-block[data-id="${blockId}"] > .bn-block-content`)
    ?.getBoundingClientRect();
  const above = rect !== undefined && event.clientY < rect.top + rect.height / 2;
  return { blockId, placement: above ? 'before' : 'after' };
}

/** Puts a finished image block at the target; one step of its own in the undo history. */
function placeImage(
  editor: DocsEditor,
  url: string,
  target: ImageTarget,
  suggesting: boolean
): ImageTarget {
  const found = editor.getBlock(target.blockId);
  const block = found ?? editor.getTextCursorPosition().block;
  const image = { type: 'image' as const, props: { url, name: '' } };
  // Track changes cannot turn a paragraph into an image; there the empty paragraph stays.
  const replace =
    !suggesting &&
    block.type === 'paragraph' &&
    block.content.length === 0 &&
    block.children.length === 0;
  const undoManager = getDocUndoManager(editor as unknown as UndoableEditor);
  undoManager?.stopCapturing();
  const placed = replace
    ? editor.updateBlock(block, image)
    : editor.insertBlocks([image], block, found ? target.placement : 'after')[0]!;
  undoManager?.stopCapturing();
  return { blockId: placed.id, placement: 'after' };
}

/**
 * Paste and drop: upload first and insert only what arrived, so the shared doc never holds an
 * empty block, and a failure or a closed tab leaves nothing behind. Several files keep their order.
 */
export async function uploadAndInsert(
  files: File[],
  target: ImageTarget,
  {
    getEditor,
    upload,
    isSuggesting,
    onAdded,
  }: {
    /** `null` once the doc the files were meant for is closed. */
    getEditor: () => DocsEditor | null;
    upload: UploadImage;
    isSuggesting: () => boolean;
    onAdded: () => void;
  }
): Promise<void> {
  let next = target;
  for (const file of files) {
    const reason = refusal(file);
    if (reason) {
      toast.error(reason);
      continue;
    }
    const loading = toast.loading('Bild wird hochgeladen …');
    try {
      const { url } = await upload(file);
      const editor = getEditor();
      if (editor?.isEditable) {
        next = placeImage(editor, url, next, isSuggesting());
        onAdded();
      }
    } catch {
      toast.error(UPLOAD_FAILED);
    } finally {
      toast.dismiss(loading);
    }
  }
}

/** The library hands out the download address, which needs a session; the doc stores the public one. */
function storedUrl(url: string): string {
  const token = shareTokenFromDownloadUrl(url);
  return token ? `/api/share/${token}/preview` : url;
}

/**
 * BlockNote's file panel with a library tab for images. Uploading is for images only, so other
 * file blocks can just embed an address.
 */
export function ImageFilePanel({
  blockId,
  sources,
  getEditor,
  onAdded,
}: FilePanelProps & {
  sources: ImageSource[];
  getEditor: () => DocsEditor | null;
  onAdded: () => void;
}) {
  const Components = useComponentsContext()!;
  const dict = useDictionary();
  const editor = useBlockNoteEditor();
  const picker = useImagePicker();
  const [loading, setLoading] = useState(false);
  const isImage = editor.getBlock(blockId)?.type === 'image';
  const canUpload = isImage && editor.uploadFile !== undefined;

  const insert = (image: PickedImage) => {
    // The editor may have been recreated since the picker opened.
    const current = getEditor();
    if (!current?.getBlock(blockId)) return;
    const url = storedUrl(image.url);
    current.updateBlock(blockId, {
      props: { url, name: image.alt, credit: image.credit },
    });
    if (url.startsWith('/api/share/')) onAdded();
  };

  const tabs = [
    ...(canUpload
      ? [
          {
            name: dict.file_panel.upload.title,
            tabPanel: <UploadTab blockId={blockId} setLoading={setLoading} />,
          },
        ]
      : []),
    ...(canUpload && sources.length > 0
      ? [
          {
            name: 'Mediathek',
            tabPanel: (
              <Components.FilePanel.TabPanel className="bn-tab-panel">
                <Components.FilePanel.Button
                  className="bn-button"
                  type="button"
                  onClick={() => {
                    editor.getExtension(FilePanelExtension)?.closeMenu();
                    picker.open({ sources, onPick: insert });
                  }}
                >
                  Bild auswählen
                </Components.FilePanel.Button>
              </Components.FilePanel.TabPanel>
            ),
          },
        ]
      : []),
    { name: dict.file_panel.embed.title, tabPanel: <EmbedTab blockId={blockId} /> },
  ];
  const [openTab, setOpenTab] = useState(tabs[0]!.name);

  return (
    <Components.FilePanel.Root
      className="bn-panel"
      defaultOpenTab={openTab}
      openTab={openTab}
      setOpenTab={setOpenTab}
      tabs={tabs}
      loading={loading}
    />
  );
}
