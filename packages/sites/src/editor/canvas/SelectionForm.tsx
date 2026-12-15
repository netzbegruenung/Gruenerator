import { siteBlocksOf } from '@gruenerator/contracts';

import { FocalPointPicker } from '../../components/editor/common/FocalPointPicker';
import { ImageUpload } from '../../components/editor/common/ImageUpload';
import { useDraft, useDraftActions, useDraftReader } from '../../draft/SiteDraftContext';
import { type EditorSelection, type ElementPanel } from '../../stores/editorStore';

import { BlockForm } from './BlockForm';
import { PhotoOrColorBackgroundField } from './PhotoOrColorBackgroundField';
import { bannerImage, contactImage, imageTarget, type ImageTarget } from './targets';

function ImageForm({ target }: { target: ImageTarget }) {
  const value = useDraft((d) => target.read(d));
  const actions = useDraftActions();
  const readDraft = useDraftReader();
  return (
    <div className="flex flex-col gap-sm">
      <ImageUpload
        value={value.url}
        onChange={(url) => target.write(actions, readDraft(), { url })}
        placeholder="Bild"
        aspectRatio={target.aspectRatio}
      />
      {value.url && (
        <FocalPointPicker
          src={value.url}
          value={value.focus}
          onChange={(focus) => target.write(actions, readDraft(), { focus })}
        />
      )}
    </div>
  );
}

/**
 * The form for the selection in the sidebar: its image, or the block's form with everything that
 * is not text on the page (links, networks, Instagram, card details).
 */
export function SelectionForm({
  selection,
  panel,
}: {
  selection: EditorSelection;
  panel: ElementPanel;
}) {
  const readDraft = useDraftReader();
  if (panel === 'image') {
    const draft = readDraft();
    const image = imageTarget(selection, draft);
    if (!image) return null;
    // Contact and Hero-Bild share their background editing with the block form: same control, same
    // confirm-on-remove, same stale-upload guard — the toolbar panel must not bypass them.
    const block = siteBlocksOf(draft.pages).find((entry) => entry.id === selection.blockId);
    if (block?.type === 'contact' || block?.type === 'heroImage') {
      return (
        <PhotoOrColorBackgroundField
          blockId={block.id}
          target={block.type === 'contact' ? contactImage(block.id) : bannerImage(block.id)}
          placeholder={block.type === 'contact' ? 'Kontakt-Hintergrund' : 'Bild'}
        />
      );
    }
    return <ImageForm target={image} />;
  }
  return <BlockForm blockId={selection.blockId} />;
}
