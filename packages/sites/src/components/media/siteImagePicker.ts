/**
 * The one image picker of Sites: every image field (hero, blocks, backgrounds, article cover and
 * pictures) opens it and gets back the URL to store. `SiteMediaPicker` renders it; picking
 * from the media library, an upload or Unsplash all end in the same `onPick(url)`.
 */
import { create } from 'zustand';

interface SiteImagePickerState {
  onPick: ((url: string) => void) | null;
  open: (onPick: (url: string) => void) => void;
  close: () => void;
}

export const useSiteImagePickerStore = create<SiteImagePickerState>((set) => ({
  onPick: null,
  open: (onPick) => set({ onPick }),
  close: () => set({ onPick: null }),
}));

/** Opens the picker; `onPick` receives the chosen image's URL. */
export function useSiteImagePicker(): (onPick: (url: string) => void) => void {
  return useSiteImagePickerStore((state) => state.open);
}
