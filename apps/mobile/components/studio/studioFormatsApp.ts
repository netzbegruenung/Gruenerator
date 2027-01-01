import { type WorkplaceTile } from '@gruenerator/contracts';
import { createOfficeItem, type CreateInProjectKind } from '@gruenerator/shared/groups';
import { useWorkplaceManifest } from '@gruenerator/shared/media-library';
import { useAuthStore } from '@gruenerator/shared/stores';
import {
  knownStudioFormat,
  type StudioFormat,
  type StudioFormatAction,
} from '@gruenerator/shared/studio';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useRef } from 'react';
import { Alert, Platform } from 'react-native';

import { CURRENT_INSTANCE } from '../../config/instance';
import { useAllowedFeatures } from '../../hooks/useEarlyAccess';
import { DEV_AUTH_BYPASS } from '../../services/devAuth';
import { isVideoEditorSupported } from '../../services/videoEditorSupport';
import { pushOfficeItem } from '../office/officeItem';

/** Without `pres`: the app has no tile for an empty presentation. */
type AppOfficeKind = Exclude<CreateInProjectKind, 'pres'>;

/**
 * The office tiles the app creates natively: an empty document, sheet, board
 * or whiteboard opens in its viewer. PDF, import and the office template
 * gallery act on web's Workplace page; the app has none of them yet.
 */
const APP_ACTIONS: Partial<Record<StudioFormatAction, AppOfficeKind>> = {
  doc: 'doc',
  sheet: 'sheet',
  board: 'board',
  whiteboard: 'whiteboard',
};

const OFFICE_TITLES: Record<AppOfficeKind, string> = {
  doc: 'Neues Dokument',
  sheet: 'Neue Tabelle',
  board: 'Neues Board',
  whiteboard: 'Neues Whiteboard',
};

/**
 * A tile of the strip: one this build knows (`format`), or one the server
 * added since, which the app opens by its page in the web viewer.
 */
export type AppTile =
  | { tile: WorkplaceTile; format: StudioFormat }
  | { tile: WorkplaceTile & { href: string }; format: null };

/**
 * Which of the server's tiles the app can open, in the server's order. Who may
 * see a tile (instance, admin) the server has decided; this only drops what
 * the app cannot do. The reason for each gap is next to it.
 */
export function appWorkplaceTiles(
  tiles: WorkplaceTile[],
  options: { videoEditorSupported: boolean }
): AppTile[] {
  return tiles.flatMap((tile): AppTile[] => {
    const format = knownStudioFormat(tile.id);
    // New since this build: only a page the web viewer may open.
    if (!format)
      return tile.href && tile.embeddable
        ? [{ tile: { ...tile, href: tile.href }, format: null }]
        : [];
    if (format.target.kind === 'action') {
      return APP_ACTIONS[format.target.action] ? [{ tile, format }] : [];
    }
    // The editor exports only where the WebView can hand the file over (iOS 26+).
    if (format.id === 'reel' && !options.videoEditorSupported) return [];
    return [{ tile, format }];
  });
}

export function useAppWorkplace() {
  const isAdmin = useAuthStore((s) => s.user?.is_admin === true) || DEV_AUTH_BYPASS;
  const { allowed } = useAllowedFeatures();
  const manifest = useWorkplaceManifest({
    instance: CURRENT_INSTANCE,
    isAdmin,
    hasSites: allowed.has('sites'),
    hasKiSchnitt: allowed.has('studio-ki-schnitt'),
  });
  const tiles = useMemo(
    () =>
      appWorkplaceTiles(manifest.tiles, {
        videoEditorSupported: isVideoEditorSupported(Platform.OS, Platform.Version),
      }),
    [manifest.tiles]
  );
  return { sections: manifest.sections, tiles };
}

/**
 * Opens a tile. An office tile creates the empty item and opens its viewer. A new canvas is minted by web's `/studio/sharepic/neu` in the web
 * viewer, as on web: the starter designs of the wide formats are composed with the
 * Konva editor, which only the web bundle carries. The tools the app has natively
 * (Simple Reel, Profilbild, Sticker-Creator, the print catalogue, Sites) open natively.
 *
 * Every web path is written out as a `web-viewer` push: the API's allowlist test
 * reads the app's source for exactly that shape.
 */
export function useOpenStudioFormat(): (entry: AppTile) => void {
  const router = useRouter();
  // One creation at a time: a second tap must not leave a second empty item behind.
  const creating = useRef(false);
  return useCallback(
    (entry: AppTile) => {
      if (entry.format === null) {
        // A tile newer than this build; the server licensed its page for the web viewer.
        router.push({
          pathname: '/(fullscreen)/web-viewer',
          params: { path: entry.tile.href, title: entry.tile.title },
        });
        return;
      }
      const format = entry.format;
      if (format.target.kind === 'action') {
        const kind = APP_ACTIONS[format.target.action];
        if (!kind || creating.current) return;
        creating.current = true;
        void createOfficeItem(kind)
          .then((id) =>
            pushOfficeItem(router, {
              id,
              title: OFFICE_TITLES[kind],
              updatedAt: '',
              // A whiteboard is a board; the web board shows it as one.
              kind: kind === 'whiteboard' ? 'board' : kind,
            })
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
        case 'profilbild':
          router.push('/(focused)/profilbild');
          return;
        case 'sticker':
          router.push('/(focused)/sticker-neu');
          return;
        case 'website':
          router.push('/(focused)/sites');
          return;
        case 'linkseite':
          router.push({
            pathname: '/(fullscreen)/web-viewer',
            params: { path: '/sites/erstellen/formate?art=links', title: format.title },
          });
          return;
        case 'visitenkarte-digital':
          router.push({
            pathname: '/(fullscreen)/web-viewer',
            params: { path: '/sites/erstellen/formate?art=karten', title: format.title },
          });
          return;
        case 'visitenkarte':
        case 'plakat':
        case 'flyer':
          router.push({
            pathname: '/(focused)/vorlagen',
            params: { cat: 'print', druck: format.id },
          });
          return;
        default:
          // Action tiles are handled above.
          return;
      }
    },
    [router]
  );
}
