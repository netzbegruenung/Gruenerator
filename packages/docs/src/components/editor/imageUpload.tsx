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
import { suggestChangesKey } from '@handlewithcare/prosemirror-suggest-changes';
import { MAX_FILE_SIZE, SUPPORTED_IMAGE_TYPES } from '@gruenerator/shared/media-library/constants';
import {
  type ImageSource,
  type PickedImage,
  useImagePicker,
} from '@gruenerator/shared/media-library/ui/imagePickerStore';
import { shareTokenFromDownloadUrl } from '@gruenerator/shared/media-library/shareUrl';
import { useState } from 'react';
import { toast } from 'sonner';
import type * as Y from 'yjs';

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

/** A failed upload must not leave the empty block BlockNote made for it in the shared doc. */
function removeEmptyBlock(editor: DocsEditor, blockId: string): void {
  const block = editor.getBlock(blockId);
  if (!block || !('url' in block.props) || block.props.url) return;
  editor.transact((tr) => {
    // Track changes would otherwise keep the block as a suggested deletion.
    tr.setMeta(suggestChangesKey, { skip: true });
    editor.removeBlocks([blockId]);
  });
}

function refusal(file: File): string | null {
  if (!(SUPPORTED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return 'Hier lassen sich nur Bilder im Format JPEG, PNG, WebP oder GIF hochladen.';
  }
  return file.size > MAX_FILE_SIZE ? 'Das Bild ist größer als 50 MB.' : null;
}

/** BlockNote's `uploadFile`: the alt text stays empty instead of becoming the file name. */
export function createUploadFile({
  getEditor,
  upload,
  onAdded,
}: {
  getEditor: () => DocsEditor | null;
  upload: UploadImage;
  onAdded: () => void;
}) {
  return async (file: File, blockId?: string) => {
    try {
      const reason = refusal(file);
      if (reason) throw new Error(reason);
      const { url } = await upload(file);
      onAdded();
      return { props: { url, name: '', credit: '' } };
    } catch (error) {
      const editor = getEditor();
      if (editor && blockId) removeEmptyBlock(editor, blockId);
      toast.error(refusal(file) ?? UPLOAD_FAILED);
      throw error;
    }
  };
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
