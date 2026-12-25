import { isAllowedMarkdownImageSrc } from '@gruenerator/shared/utils';

/**
 * `img` override shared by every renderer of model text in the chat (Streamdown
 * and react-markdown maps). Model output can be steered by untrusted material,
 * and an `<img>` is fetched the moment it renders, so only images from the
 * app's own origins load; anything else shows its alt text. The check itself
 * lives in `@gruenerator/shared` (`isAllowedMarkdownImageSrc`), shared with the
 * mobile renderer.
 */

/** Origins images may load from: the page itself and the configured API host
 *  (the desktop shell runs on `tauri://localhost` but serves from the API host). */
export function getAllowedImageOrigins(): string[] {
  const origins: string[] = [];
  if (typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol)) {
    origins.push(window.location.origin);
  }
  const apiBase = (import.meta.env as unknown as Record<string, string | undefined>)
    .VITE_API_BASE_URL;
  if (apiBase && /^https?:/i.test(apiBase)) {
    try {
      origins.push(new URL(apiBase).origin);
    } catch {
      // A malformed base contributes no origin.
    }
  }
  return origins;
}

export function MarkdownImage({ src, alt }: { src?: string | Blob; alt?: string; node?: unknown }) {
  if (typeof src !== 'string' || !isAllowedMarkdownImageSrc(src, getAllowedImageOrigins())) {
    return alt ? <span>{alt}</span> : null;
  }
  return (
    <img
      src={src}
      alt={alt ?? ''}
      referrerPolicy="no-referrer"
      loading="lazy"
      className="my-2 h-auto max-w-full rounded-lg"
    />
  );
}
