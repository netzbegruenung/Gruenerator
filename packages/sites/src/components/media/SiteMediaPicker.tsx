/**
 * SiteMediaPicker
 * The image picker of every Sites image field (`useSiteImagePicker`): the media library, with
 * upload, and Unsplash. A pick ends the dialog; Unsplash photos are taken over on the server first,
 * which records their credit and reports the download to Unsplash.
 */

import { type StockImage } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { MediaPickerGrid, UnsplashPickerGrid } from '@gruenerator/shared/media-library/ui';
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

import { useSiteImagePickerStore } from './siteImagePicker';
import { rememberUnsplashCredit } from './unsplashCredits';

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

export function SiteMediaPicker() {
  const onPick = useSiteImagePickerStore((state) => state.onPick);
  const close = useSiteImagePickerStore((state) => state.close);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Read out through the central announcer: a region mounting with its text is skipped by some readers.
  useAnnouncement(error ?? '', 'assertive');

  const choose = (url: string) => {
    onPick?.(url);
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
        choose(res.body.url);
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

  return (
    <Dialog
      open={onPick !== null}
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
        {onPick && (
          <Tabs defaultValue="mediathek" className="flex min-h-0 flex-1 flex-col">
            <TabsList className="mx-5 mt-4 self-start">
              <TabsTrigger value="mediathek">Mediathek</TabsTrigger>
              <TabsTrigger value="unsplash">Unsplash</TabsTrigger>
            </TabsList>
            <TabsContent
              value="mediathek"
              className="min-h-[200px] flex-1 overflow-y-auto px-5 py-4"
            >
              <MediaPickerGrid
                type="image"
                onPick={(item) => choose(item.mediaUrl || previewUrl(item.shareToken))}
                onUploaded={(result) => choose(previewUrl(result.shareToken))}
              />
            </TabsContent>
            <TabsContent
              value="unsplash"
              className="min-h-[200px] flex-1 overflow-y-auto px-5 py-4"
            >
              {error && <p className="m-0 mb-3 text-sm text-error">{error}</p>}
              <UnsplashPickerGrid onPick={(image) => void takeFromUnsplash(image)} busy={busy} />
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default SiteMediaPicker;
