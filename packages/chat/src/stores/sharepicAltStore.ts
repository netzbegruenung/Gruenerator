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

/** The alt text confirmed for one image: this session's, else the one saved on the variant. */
export function useConfirmedAltText(
  variantId: string,
  saved: Record<string, string> | undefined,
  key: string
): string | null {
  const session = useSharepicAltStore((s) => s.byVariant[variantId]?.[key]);
  return session ?? saved?.[key] ?? null;
}
