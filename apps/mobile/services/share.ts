/**
 * Mobile Share Service
 * Platform-specific sharing functionality using Expo APIs
 */

import { getPlatformShareUrl, type SharePlatform } from '@gruenerator/shared';
import { stripDataUrlPrefix } from '@gruenerator/shared/utils';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import { Share as RNShare, Linking, Platform } from 'react-native';

import { getErrorMessage } from '../utils/errors';

import { writeShareFile } from './shareCache';

/**
 * Check if native sharing is available on this device
 */
export async function isShareAvailable(): Promise<boolean> {
  return Sharing.isAvailableAsync();
}

/**
 * Share a local file (video/image) via native share sheet
 * @param fileUri - Local file URI to share
 * @param options - Optional mime type and dialog title
 */
export async function shareFile(
  fileUri: string,
  options?: {
    mimeType?: string;
    dialogTitle?: string;
    /** The file's UTI. iOS routes the document by this one, not by `mimeType`. */
    uti?: string;
  }
): Promise<void> {
  const isAvailable = await Sharing.isAvailableAsync();
  if (!isAvailable) {
    throw new Error('Sharing is not available on this device');
  }

  await Sharing.shareAsync(fileUri, {
    mimeType: options?.mimeType || 'video/mp4',
    dialogTitle: options?.dialogTitle || 'Teilen',
    UTI: Platform.OS === 'ios' ? (options?.uti ?? 'public.movie') : undefined,
  });
}

/**
 * Share a URL or text via native share sheet
 * @param url - URL to share
 * @param title - Optional title
 * @param message - Optional message
 */
/**
 * Share a base64-encoded image via the native share sheet. (Pattern shared by
 * chat's generated images and the sharepic result view.)
 */
export async function shareBase64Image(base64: string, dialogTitle = 'Bild teilen'): Promise<void> {
  await shareBytesAsFile(
    base64ToBytes(base64),
    `share_${Date.now()}.png`,
    dialogTitle,
    'image/png'
  );
}

/** Extension → mime, for sharing a compute export (a filled form, a CSV). iOS
 *  picks the target app from the type, so a wrong one lands the file nowhere. */
const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  csv: 'text/csv',
  ics: 'text/calendar',
  json: 'application/json',
  txt: 'text/plain',
  md: 'text/markdown',
  png: 'image/png',
  // The exports an embedded editor produces: canvas ZIPs, presentation decks,
  // document exports. Without an entry each fell back to
  // application/octet-stream, which iOS cannot route to any app.
  zip: 'application/zip',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  odt: 'application/vnd.oasis.opendocument.text',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

/** iOS routes a shared document by its UTI, not by its MIME type. */
const UTI_BY_MIME: Record<string, string> = {
  'image/png': 'public.png',
  'image/jpeg': 'public.jpeg',
  'application/pdf': 'com.adobe.pdf',
  'application/zip': 'public.zip-archive',
  'text/calendar': 'com.apple.ical.ics',
  'video/mp4': 'public.mpeg-4',
};

export function mimeFromFileName(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return MIME_BY_EXTENSION[ext] ?? 'application/octet-stream';
}

/**
 * Share arbitrary bytes as a named file. The NAME matters: compute assets are
 * served from uuid URLs, so the extension only exists in the metadata — writing
 * the uuid instead would produce a file no app knows how to open.
 */
export async function shareBytesAsFile(
  bytes: Uint8Array,
  fileName: string,
  dialogTitle = 'Datei teilen',
  /**
   * Overrides the extension-derived type. The WebView bridge carries the real
   * MIME from the page, which beats guessing from a name the page also chose.
   */
  mimeType?: string
): Promise<void> {
  const type = mimeType ?? mimeFromFileName(fileName);
  const file = writeShareFile(bytes, fileName);
  await shareLocalFile(file.uri, type, dialogTitle);
}

/** Shares a file that is already on disk, typed for iOS by its MIME. */
export async function shareLocalFile(uri: string, mimeType: string, dialogTitle: string) {
  await shareFile(uri, { mimeType, dialogTitle, uti: UTI_BY_MIME[mimeType] ?? 'public.data' });
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(stripDataUrlPrefix(base64));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function shareUrl(url: string, title?: string, message?: string): Promise<boolean> {
  try {
    const shareContent =
      Platform.OS === 'ios'
        ? { url, message, title }
        : { message: message ? `${message}\n${url}` : url, title };

    const result = await RNShare.share(shareContent);

    return result.action === RNShare.sharedAction;
  } catch (error: unknown) {
    console.error('[ShareService] shareUrl error:', getErrorMessage(error));
    return false;
  }
}

/**
 * Copy text to clipboard
 * @param text - Text to copy
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await Clipboard.setStringAsync(text);
    return true;
  } catch (error: unknown) {
    console.error('[ShareService] copyToClipboard error:', getErrorMessage(error));
    return false;
  }
}

/**
 * Get clipboard content
 */
export async function getClipboardContent(): Promise<string> {
  return Clipboard.getStringAsync();
}

/**
 * Open a social platform share dialog
 * Opens Twitter, Facebook, or LinkedIn with pre-filled text
 * @param platform - Platform to share to
 * @param text - Text to share
 * @param url - Optional URL to include
 */
export async function openPlatformShare(
  platform: SharePlatform,
  text: string,
  url?: string
): Promise<boolean> {
  const shareUrl = getPlatformShareUrl(platform, text, url);

  if (!shareUrl) {
    // Platform doesn't have a web share URL (e.g., Instagram)
    // Fall back to native share sheet
    return shareUrl ? await shareUrlViaNative(text, url) : false;
  }

  try {
    const canOpen = await Linking.canOpenURL(shareUrl);
    if (canOpen) {
      await Linking.openURL(shareUrl);
      return true;
    }
    return false;
  } catch (error: unknown) {
    console.error(
      `[ShareService] openPlatformShare error for ${platform}:`,
      getErrorMessage(error)
    );
    return false;
  }
}

/**
 * Share via native share sheet as fallback
 */
async function shareUrlViaNative(text: string, url?: string): Promise<boolean> {
  return shareUrl(url || '', undefined, text);
}

/**
 * Check if a URL can be opened
 */
export async function canOpenUrl(url: string): Promise<boolean> {
  try {
    return Linking.canOpenURL(url);
  } catch {
    return false;
  }
}

/**
 * Open a URL in the default browser. iOS can refuse that hand-off
 * (`Unable to open URL`, GlitchTip #669); a web link then opens in the
 * in-app browser instead of doing nothing.
 */
export async function openUrl(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch (error: unknown) {
    if (/^https?:\/\//i.test(url)) {
      try {
        await WebBrowser.openBrowserAsync(url);
        return true;
      } catch {
        // fall through to the log below
      }
    }
    console.error('[ShareService] openUrl error:', getErrorMessage(error));
    return false;
  }
}

/**
 * Share service object for convenient access
 */
export const shareService = {
  isShareAvailable,
  shareFile,
  shareUrl,
  copyToClipboard,
  getClipboardContent,
  openPlatformShare,
  canOpenUrl,
  openUrl,
};
