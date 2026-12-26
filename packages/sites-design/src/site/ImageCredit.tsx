/** @jsxRuntime automatic @jsxImportSource react */
/**
 * Credits for photos hotlinked from Unsplash, shown directly at the image. The page renderer and
 * the editor preview hand the recorded credits down once (`ImageCreditsProvider`); every picture
 * asks for its own. A photo whose credit is not recorded still names Unsplash.
 */
import {
  isUnsplashPhotoUrl,
  UNSPLASH_REFERRAL_URL,
  type UnsplashCredit,
  type UnsplashCredits,
} from '@gruenerator/contracts';
import { createContext, type ReactNode, useContext } from 'react';

const NO_CREDITS: UnsplashCredits = {};
const ImageCreditsContext = createContext<UnsplashCredits>(NO_CREDITS);
/** „Foto“ in the page's language. */
const PhotoLabelContext = createContext('Foto');

export function ImageCreditsProvider({
  credits,
  photoLabel = 'Foto',
  children,
}: {
  credits: UnsplashCredits | undefined;
  photoLabel?: string;
  children: ReactNode;
}) {
  return (
    <ImageCreditsContext.Provider value={credits ?? NO_CREDITS}>
      <PhotoLabelContext.Provider value={photoLabel}>{children}</PhotoLabelContext.Provider>
    </ImageCreditsContext.Provider>
  );
}

/** What an image owes: a known photographer, Unsplash alone, or nothing (own images). */
export type ImageCreditOf = { credit: UnsplashCredit | null } | null;

export function useImageCredit(url: string): ImageCreditOf {
  const credits = useContext(ImageCreditsContext);
  if (!isUnsplashPhotoUrl(url)) return null;
  return { credit: credits[url] ?? null };
}

/**
 * „Foto: Name / Unsplash“. Without links where the picture already sits inside a link (a card),
 * since links cannot nest.
 */
export function ImageCreditText({
  owed,
  linked = true,
}: {
  owed: NonNullable<ImageCreditOf>;
  linked?: boolean;
}) {
  const label = useContext(PhotoLabelContext);
  const { credit } = owed;
  if (!linked) return <>{`${label}: ${credit ? `${credit.photographer} / ` : ''}Unsplash`}</>;
  return (
    <>
      {`${label}: `}
      {credit && (
        <>
          <a href={credit.profileUrl}>{credit.photographer}</a>
          {' / '}
        </>
      )}
      <a href={UNSPLASH_REFERRAL_URL}>Unsplash</a>
    </>
  );
}
