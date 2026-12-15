import { useMediaPicker, type MediaItem } from '@gruenerator/shared/media-library';
import { ToggleGroup, ToggleGroupItem } from '@gruenerator/ui';
import { useState } from 'react';

import { FocalPointPicker } from '../../components/editor/common/FocalPointPicker';
import { ImageUpload } from '../../components/editor/common/ImageUpload';
import { useDraftActions, useDraftBlock } from '../../draft/SiteDraftContext';
import { ConfirmAlert } from '../publish/DeleteSiteDialog';

import { BackgroundColorGroup } from './BlockBackgroundField';

const BILD = 'bild';
const FARBE = 'farbe';

/**
 * The contact block's background, one control for both variants: a photo or a colour. The mode
 * comes from the stored URL — no extra field. "Bild" with no photo yet opens the image picker
 * right away (cancel keeps the colour); "Farbe" with a photo set asks first, then drops the image
 * assignment and its focus point in one draft change, so undo restores both. The media file
 * itself is never deleted. A new photo starts without the old crop.
 */
export function ContactBackgroundField({ blockId }: { blockId: string }) {
  const block = useDraftBlock(blockId, 'contact');
  const { setBlockField } = useDraftActions();
  const { openImagePicker } = useMediaPicker();
  const [askRemove, setAskRemove] = useState(false);
  if (!block) return null;
  const { backgroundImageUrl, backgroundFocus } = block;
  const mode = backgroundImageUrl !== '' ? BILD : FARBE;
  const labelId = `${blockId}-background`;

  const pickImage = () =>
    openImagePicker((items: MediaItem[]) => {
      const item = items[0];
      if (item) {
        setBlockField(blockId, 'contact', {
          backgroundImageUrl: item.mediaUrl || `/api/share/${item.shareToken}/preview`,
          backgroundFocus: null,
        });
      }
    });

  const onModeChange = (next: string) => {
    if (next === BILD) {
      if (backgroundImageUrl === '') pickImage();
      return;
    }
    if (next === FARBE && backgroundImageUrl !== '') setAskRemove(true);
  };

  const setImage = (url: string) => {
    if (url === '') {
      setAskRemove(true);
      return;
    }
    setBlockField(blockId, 'contact', {
      backgroundImageUrl: url,
      // A different photo starts without the previous crop.
      ...(url !== backgroundImageUrl ? { backgroundFocus: null } : {}),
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
              value={backgroundImageUrl}
              onChange={setImage}
              aspectRatio="16/9"
              placeholder="Kontakt-Hintergrund"
            />
            {backgroundImageUrl !== '' && (
              <FocalPointPicker
                src={backgroundImageUrl}
                value={backgroundFocus ?? null}
                onChange={(focus) => setBlockField(blockId, 'contact', { backgroundFocus: focus })}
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
        description="Die Bildzuordnung wird vom Kontaktblock entfernt, der Ausschnitt damit auch. Die Datei bleibt in der Mediathek. Rückgängig stellt beides wieder her."
        confirmLabel="Entfernen"
        onConfirm={() => {
          setAskRemove(false);
          setBlockField(blockId, 'contact', { backgroundImageUrl: '', backgroundFocus: null });
        }}
      />
    </div>
  );
}
