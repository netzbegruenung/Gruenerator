/**
 * ImagePicker
 * The dialog behind `useImagePicker`: the media library, with upload, and Unsplash, as far as the
 * request names them. A pick ends the dialog; Unsplash photos are taken over on the server first,
 * which records their credit and reports the download to Unsplash.
 */

import { type StockImage } from '@gruenerator/contracts';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useAnnouncement,
} from '@gruenerator/ui';
import { useState } from 'react';

import { getContractsClient } from '../../api/index.js';

import { type PickedImage, useImagePickerStore } from './imagePickerStore.js';
import { MediaPickerGrid } from './MediaPickerGrid.js';
import { rememberUnsplashCredit } from './unsplashCredits.js';
import { UnsplashPickerGrid } from './UnsplashPickerGrid.js';

const previewUrl = (shareToken: string) => `/api/share/${shareToken}/preview`;

/** Unsplash's photo id, from the download link its API hands out with every photo. */
function unsplashPhotoId(image: StockImage): string | null {
  try {
    const { pathname } = new URL(image.attribution?.downloadLocation ?? '');
    return /^\/photos\/([\w-]+)\/download$/.exec(pathname)?.[1] ?? null;
  } catch {
    return null;
  }
}

export function ImagePicker() {
  const request = useImagePickerStore((state) => state.request);
  const close = useImagePickerStore((state) => state.close);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Read out through the central announcer: a region mounting with its text is skipped by some readers.
  useAnnouncement(error ?? '', 'assertive');

  const choose = (image: PickedImage) => {
    request?.onPick(image);
    setError(null);
    close();
  };

  const takeFromUnsplash = async (image: StockImage) => {
    const photoId = unsplashPhotoId(image);
    if (!photoId) return;
    setBusy(image.filename);
    setError(null);
    try {
      const res = await getContractsClient().unsplash.usePhoto({ params: { photoId } });
      if (res.status === 200) {
        rememberUnsplashCredit(res.body.url, res.body.credit);
        choose({
          url: res.body.url,
          credit: `Foto: ${res.body.credit.photographer} / Unsplash`,
          alt: '',
        });
      } else if (res.status === 404 || res.status === 429 || res.status === 500) {
        setError(res.body.message);
      } else {
        setError('Das Foto ließ sich nicht übernehmen.');
      }
    } catch {
      setError('Das Foto ließ sich nicht übernehmen.');
    } finally {
      setBusy(null);
    }
  };

  const mediathek = (
    <MediaPickerGrid
      type="image"
      onPick={(item) =>
        choose({
          url: item.mediaUrl || previewUrl(item.shareToken),
          credit: '',
          alt: item.altText ?? '',
        })
      }
      onUploaded={(result) => choose({ url: previewUrl(result.shareToken), credit: '', alt: '' })}
    />
  );
  const unsplash = (
    <>
      {error && <p className="m-0 mb-3 text-sm text-error">{error}</p>}
      <UnsplashPickerGrid onPick={(image) => void takeFromUnsplash(image)} busy={busy} />
    </>
  );
  const panels = { mediathek, unsplash };
  const labels = { mediathek: 'Mediathek', unsplash: 'Unsplash' };
  const panelClass = 'min-h-[200px] flex-1 overflow-y-auto px-5 py-4';
  const sources = request?.sources ?? [];

  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) {
          setError(null);
          close();
        }
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="flex max-h-[85dvh] flex-col gap-0 p-0 sm:max-w-[800px]"
      >
        <DialogHeader className="border-b border-grey-200 px-5 py-4 dark:border-grey-700">
          <DialogTitle>Bild auswählen</DialogTitle>
        </DialogHeader>
        {sources.length === 1 && <div className={panelClass}>{panels[sources[0]!]}</div>}
        {sources.length > 1 && (
          <Tabs defaultValue={sources[0]} className="flex min-h-0 flex-1 flex-col">
            <TabsList className="mx-5 mt-4 self-start">
              {sources.map((source) => (
                <TabsTrigger key={source} value={source}>
                  {labels[source]}
                </TabsTrigger>
              ))}
            </TabsList>
            {sources.map((source) => (
              <TabsContent key={source} value={source} className={panelClass}>
                {panels[source]}
              </TabsContent>
            ))}
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}
