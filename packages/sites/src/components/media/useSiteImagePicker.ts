import {
  useImagePicker,
  type ImageSource,
} from '@gruenerator/shared/media-library/ui/imagePickerStore';
import { useCallback } from 'react';

const SITE_SOURCES: ImageSource[] = ['mediathek', 'unsplash'];

/** Opens the picker of every Sites image field; `onPick` receives the URL to store. */
export function useSiteImagePicker(): (onPick: (url: string) => void) => void {
  const { open } = useImagePicker();
  return useCallback(
    (onPick) => open({ sources: SITE_SOURCES, onPick: ({ url }) => onPick(url) }),
    [open]
  );
}
