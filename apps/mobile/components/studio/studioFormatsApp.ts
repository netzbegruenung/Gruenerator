import { createOfficeItem, type CreateInProjectKind } from '@gruenerator/shared/groups';
import { useAuthStore } from '@gruenerator/shared/stores';
import {
  STUDIO_FORMATS,
  type StudioFormat,
  type StudioFormatAction,
} from '@gruenerator/shared/studio';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useRef } from 'react';
import { Alert, Platform } from 'react-native';

import { DEV_AUTH_BYPASS } from '../../services/devAuth';
import { isVideoEditorSupported } from '../../services/videoEditorSupport';
import { pushOfficeItem } from '../office/officeItem';

/**
 * The office tiles the app creates natively: an empty document, sheet or board
 * opens in its own viewer. The whiteboard, PDF, import and the office template
 * gallery act on web's Workplace page; the app has none of them yet.
 */
const APP_ACTIONS: Partial<Record<StudioFormatAction, CreateInProjectKind>> = {
  doc: 'doc',
  sheet: 'sheet',
  board: 'board',
};

const OFFICE_TITLES: Record<CreateInProjectKind, string> = {
  doc: 'Neues Dokument',
  sheet: 'Neue Tabelle',
  board: 'Neues Board',
};

/** Which tiles of web's format strip the app offers; the reason for each gap is next to it. */
export function appStudioFormats(options: {
  isAdmin: boolean;
  videoEditorSupported: boolean;
}): StudioFormat[] {
  return STUDIO_FORMATS.filter((format) => {
    if (format.target.kind === 'action') return APP_ACTIONS[format.target.action] !== undefined;
    switch (format.id) {
      // Admin-only on web too (`adminToolsGate`), the same gate as Parteitage in the app.
      case 'ki-schnitt':
        return options.isAdmin;
      // The editor exports only where the WebView can hand the file over (iOS 26+).
      case 'reel':
        return options.videoEditorSupported;
      default:
        return true;
    }
  });
}

export function useAppStudioFormats(): StudioFormat[] {
  const isAdmin = useAuthStore((s) => s.user?.is_admin === true) || DEV_AUTH_BYPASS;
  return useMemo(
    () =>
      appStudioFormats({
        isAdmin,
        videoEditorSupported: isVideoEditorSupported(Platform.OS, Platform.Version),
      }),
    [isAdmin]
  );
}

/**
 * Opens a tile. An office tile creates the empty item and opens its viewer. A new canvas is minted by web's `/studio/sharepic/neu` in the web
 * viewer, as on web: the starter designs of the wide formats are composed with the
 * Konva editor, which only the web bundle carries. The tools the app has natively
 * (Simple Reel, Sticker-Creator) open natively.
 *
 * Every web path is written out as a `web-viewer` push: the API's allowlist test
 * reads the app's source for exactly that shape.
 */
export function useOpenStudioFormat(): (format: StudioFormat) => void {
  const router = useRouter();
  // One creation at a time: a second tap must not leave a second empty item behind.
  const creating = useRef(false);
  return useCallback(
    (format: StudioFormat) => {
      if (format.target.kind === 'action') {
        const kind = APP_ACTIONS[format.target.action];
        if (!kind || creating.current) return;
        creating.current = true;
        void createOfficeItem(kind)
          .then((id) =>
            pushOfficeItem(router, { id, title: OFFICE_TITLES[kind], updatedAt: '', kind })
          )
          .catch((err: unknown) =>
            Alert.alert(
              'Nicht angelegt',
              err instanceof Error ? err.message : 'Bitte versuche es erneut.'
            )
          )
          .finally(() => {
            creating.current = false;
          });
        return;
      }
      if (format.target.kind === 'canvas') {
        router.push({
          pathname: '/(fullscreen)/web-viewer',
          params: {
            path: `/studio/sharepic/neu?format=${format.target.format}`,
            title: 'newTitle' in format ? format.newTitle : format.title,
          },
        });
        return;
      }
      switch (format.id) {
        case 'reel':
          router.push('/(fullscreen)/video-editor');
          return;
        case 'untertitel':
          router.push('/(focused)/reel');
          return;
        case 'ki-schnitt':
          router.push({
            pathname: '/(fullscreen)/web-viewer',
            params: { path: '/studio/ki-schnitt', title: 'KI-Schnitt' },
          });
          return;
        case 'sticker':
          router.push('/(focused)/sticker-neu');
          return;
        default:
          // Action tiles are handled above.
          return;
      }
    },
    [router]
  );
}
