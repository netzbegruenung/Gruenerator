import { create } from 'zustand';

/**
 * Alt texts the person confirmed in this session, per variant and image
 * (`<version>:<slide>`). The persisted copy lives on the variant itself
 * (`confirmedAlts`) and is what a reload reads; this store only bridges the
 * moment between confirming and the thread being loaded again (#6269).
 */
interface SharepicAltStore {
  byVariant: Record<string, Record<string, string>>;
  set: (variantId: string, key: string, text: string) => void;
  clear: (variantId: string) => void;
}

export const useSharepicAltStore = create<SharepicAltStore>((set) => ({
  byVariant: {},
  set: (variantId, key, text) =>
    set((s) => ({
      byVariant: { ...s.byVariant, [variantId]: { ...s.byVariant[variantId], [key]: text } },
    })),
  clear: (variantId) =>
    set((s) => {
      const { [variantId]: _dropped, ...rest } = s.byVariant;
      return { byVariant: rest };
    }),
}));

/**
 * `<version>:<slide>`, the key a confirmed alt text is kept under. Version 0 (the chat has not
 * seen a canvas version yet) is the image as minted, which the canvas stores as version 1, so
 * both share one key: 0 is written and read as 1 (#6409).
 */
export const altTextKey = (version: number, slide: number) => `${Math.max(version, 1)}:${slide}`;

/** Rows saved before the normalization hold the mint under `0:<slide>`. */
function legacyKey(key: string): string | null {
  return key.startsWith('1:') ? `0:${key.slice(2)}` : null;
}

/** The alt text confirmed for one image: this session's, else the one saved on the variant. */
export function useConfirmedAltText(
  variantId: string,
  saved: Record<string, string> | undefined,
  key: string
): string | null {
  const session = useSharepicAltStore((s) => s.byVariant[variantId]?.[key]);
  const legacy = legacyKey(key);
  return session ?? saved?.[key] ?? (legacy ? saved?.[legacy] : undefined) ?? null;
}
