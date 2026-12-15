import { type SiteImageFocus } from '@gruenerator/contracts';
import { useMediaPicker, type MediaItem } from '@gruenerator/shared/media-library';
import { ToggleGroup, ToggleGroupItem } from '@gruenerator/ui';
import { useRef, useState } from 'react';

import { FocalPointPicker } from '../../components/editor/common/FocalPointPicker';
import { ImageUpload } from '../../components/editor/common/ImageUpload';
import { useDraft, useDraftActions, useDraftReader } from '../../draft/SiteDraftContext';
import { ConfirmAlert } from '../publish/DeleteSiteDialog';

import { BackgroundColorGroup } from './BlockBackgroundField';
import { bumpBackgroundImageVersion, isStaleBackgroundUpload, type ImageTarget } from './targets';

const BILD = 'bild';
const FARBE = 'farbe';

/**
 * A photo-or-colour block's background (contact, Hero-Bild), one control for both variants. The
 * mode comes from the stored URL — no extra field. "Bild" with no photo yet opens the image
 * picker right away (cancel keeps the colour); "Farbe" with a photo set asks first, then drops
 * the image assignment and its focus point in one draft change, so undo restores both. The
 * media file itself is never deleted. A new photo starts without the old crop.
 */
export function PhotoOrColorBackgroundField({
  blockId,
  target,
  placeholder,
}: {
  blockId: string;
  /** The block's background image (see targets.ts); also decides the mode. */
  target: ImageTarget;
  placeholder: string;
}) {
  const value = useDraft((d) => target.read(d));
  const actions = useDraftActions();
  const readDraft = useDraftReader();
  const { openImagePicker } = useMediaPicker();
  const [askRemove, setAskRemove] = useState(false);
  // While an upload runs, lock the toggle, and capture the block's image version at upload start —
  // a result is dropped when the version moved on since (removal or a newer upload; checked
  // centrally in targets.ts, so the sidebar's second instance is covered, too). The last-started
  // image selection wins.
  const [uploading, setUploading] = useState(false);
  const uploadVersion = useRef<number | null>(null);
  const mode = value.url !== '' ? BILD : FARBE;
  const labelId = `${blockId}-background`;

  const write = (patch: { url?: string; focus?: SiteImageFocus | null }) =>
    target.write(actions, readDraft(), patch);

  const pickImage = () =>
    openImagePicker((items: MediaItem[]) => {
      const item = items[0];
      if (item) {
        // A fresh selection supersedes any in-flight upload: bump the version, then write.
        bumpBackgroundImageVersion(blockId);
        write({
          url: item.mediaUrl || `/api/share/${item.shareToken}/preview`,
          focus: null,
        });
      }
    });

  const onModeChange = (next: string) => {
    if (next === BILD) {
      if (value.url === '') pickImage();
      return;
    }
    if (next === FARBE && value.url !== '') setAskRemove(true);
  };

  const setImage = (url: string) => {
    if (url === '') {
      setAskRemove(true);
      return;
    }
    // Stale upload result: the photo was removed or a newer upload started (possibly via the
    // other editing path) since this upload began — do not overwrite it.
    if (uploadVersion.current !== null && isStaleBackgroundUpload(blockId, uploadVersion.current))
      return;
    write({
      url,
      // A different photo starts without the previous crop.
      ...(url !== value.url ? { focus: null } : {}),
    });
  };

  return (
    <div className="mt-md">
      <p id={labelId} className="mb-1.5 block text-sm font-medium text-foreground">
        Hintergrund
      </p>
      <div role="group" aria-labelledby={labelId} className="flex flex-col gap-md">
        <ToggleGroup
          type="single"
          value={mode}
          onValueChange={onModeChange}
          disabled={uploading}
          variant="outline"
          className="flex-wrap justify-start"
        >
          <ToggleGroupItem value={BILD} className="h-auto px-3 py-2">
            Bild
          </ToggleGroupItem>
          <ToggleGroupItem value={FARBE} className="h-auto px-3 py-2">
            Farbe
          </ToggleGroupItem>
        </ToggleGroup>
        {mode === BILD ? (
          <div>
            <ImageUpload
              value={value.url}
              onChange={setImage}
              aspectRatio={target.aspectRatio}
              placeholder={placeholder}
              onUploadStateChange={(isUploading) => {
                setUploading(isUploading);
                // A new upload supersedes older in-flight ones: bump and capture the version.
                if (isUploading) uploadVersion.current = bumpBackgroundImageVersion(blockId);
              }}
            />
            {value.url !== '' && (
              <FocalPointPicker
                src={value.url}
                value={value.focus}
                onChange={(focus) => write({ focus })}
              />
            )}
          </div>
        ) : (
          <BackgroundColorGroup blockId={blockId} />
        )}
      </div>
      <ConfirmAlert
        open={askRemove}
        onOpenChange={setAskRemove}
        title="Hintergrundbild entfernen?"
        description="Die Bildzuordnung wird vom Block entfernt, der Ausschnitt damit auch. Die Datei bleibt in der Mediathek. Rückgängig stellt beides wieder her."
        confirmLabel="Entfernen"
        onConfirm={() => {
          setAskRemove(false);
          write({ url: '', focus: null });
        }}
      />
    </div>
  );
}
