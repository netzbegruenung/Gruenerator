/**
 * The one image picker of Sites and Docs: an image field or block asks for a picture from the
 * given sources, `ImagePicker` renders the dialog. No UI in here, so the docs editor can ask for
 * a picture without pulling the dialog into its bundle.
 */
import { useMemo } from 'react';
import { create } from 'zustand';

export type ImageSource = 'mediathek' | 'unsplash';

export interface PickedImage {
  url: string;
  /** Only Unsplash photos owe a credit; otherwise empty. */
  credit: string;
  alt: string;
}

export interface ImagePickerRequest {
  sources: ImageSource[];
  onPick: (image: PickedImage) => void;
}

interface ImagePickerState {
  request: ImagePickerRequest | null;
  open: (request: ImagePickerRequest) => void;
  close: () => void;
}

export const useImagePickerStore = create<ImagePickerState>((set) => ({
  request: null,
  open: (request) => set({ request }),
  close: () => set({ request: null }),
}));

export function useImagePicker(): Pick<ImagePickerState, 'open'> {
  const open = useImagePickerStore((state) => state.open);
  return useMemo(() => ({ open }), [open]);
}
