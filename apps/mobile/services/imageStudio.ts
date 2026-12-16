/**
 * Image Studio Service
 * Mobile service for image-studio file handling
 */

import { stripDataUrlPrefix } from '@gruenerator/shared/utils';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import { Alert, Linking } from 'react-native';

import { getErrorMessage } from '../utils/errors';

import { alertSavedToGallery } from './gallery';

/**
 * Request camera permissions
 */
export async function requestCameraPermission(): Promise<boolean> {
  const { status } = await ImagePicker.requestCameraPermissionsAsync();
  if (status !== 'granted') {
    Alert.alert(
      'Kamera-Berechtigung',
      'Bitte erlaube den Zugriff auf die Kamera, um Fotos aufzunehmen.'
    );
    return false;
  }
  return true;
}

/**
 * Convert base64 to file URI for sharing/saving
 */
export async function base64ToFileUri(
  base64Data: string,
  filename: string = `sharepic_${Date.now()}.png`
): Promise<string> {
  // Remove data URI prefix if present
  const cleanBase64 = stripDataUrlPrefix(base64Data);

  const file = new File(Paths.cache, filename);

  // Convert base64 to Uint8Array
  const binaryString = atob(cleanBase64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  // Write to file
  file.writeSync(bytes);

  return file.uri;
}

/**
 * An alert that resolves once it is gone. iOS shows an alert in its own key
 * window; a share sheet requested while it is still up finds no view
 * controller to present from, and `shareAsync` rejects. `onPress` only fires
 * after the alert has been dismissed, so waiting for it is waiting for the
 * screen to be free again.
 */
function alertAndWait(title: string, message: string): Promise<void> {
  return new Promise((resolve) => {
    Alert.alert(title, message, [{ text: 'OK', onPress: () => resolve() }], {
      // Android: a tap outside closes the dialog without a button.
      onDismiss: () => resolve(),
    });
  });
}

/**
 * The declined-permission alert, with a way to change it. Once photo access is
 * denied the system never asks again, so a plain notice was a dead end on
 * every further tap. Resolves like `alertAndWait`, with `true` when the person
 * chose Settings — they are leaving the app, so nothing should follow.
 */
function alertPermissionDeclined(video: boolean): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      'Galerie-Berechtigung',
      `Bitte erlaube den Zugriff auf die Galerie, um ${video ? 'Videos' : 'Bilder'} zu speichern.`,
      [
        { text: 'OK', style: 'cancel', onPress: () => resolve(false) },
        {
          text: 'Einstellungen öffnen',
          onPress: () => {
            void Linking.openSettings().catch(() => {});
            resolve(true);
          },
        },
      ],
      { onDismiss: () => resolve(false) }
    );
  });
}

/**
 * Saves a file that is already on disk to the gallery (write-only permission),
 * then confirms with a way into the gallery.
 *
 * True when nothing is left to do: the file is saved, or the person declined
 * access before and chose to open Settings now. False when it is not saved and
 * they stay in the app — declined, or the write failed — so a caller may offer
 * the share sheet instead. The user has been told either way, and the call
 * returns only once that alert is closed, so the share sheet does not open
 * under it (GlitchTip MOBILE-I/J: the web viewer's fallback did so).
 */
export async function saveFileToGallery(fileUri: string, mime: string): Promise<boolean> {
  const video = mime.toLowerCase().startsWith('video/');
  try {
    // Write-only: saving only, never reading the library.
    const { status } = await MediaLibrary.requestPermissionsAsync(true);
    if (status !== 'granted') {
      return await alertPermissionDeclined(video);
    }
    // SDK 56 class-based API — saveToLibraryAsync now throws. `asset.id` is the
    // MediaStore content URI on Android — the only handle that lets the success
    // alert offer a way into the gallery.
    const asset = await MediaLibrary.Asset.create(fileUri);
    alertSavedToGallery(
      asset.id,
      video
        ? 'Das Video wurde in der Galerie gespeichert.'
        : 'Das Bild wurde in der Galerie gespeichert.'
    );
    return true;
  } catch (error: unknown) {
    console.error('[ImageStudioService] saveFileToGallery error:', getErrorMessage(error));
    await alertAndWait(
      'Fehler',
      video
        ? 'Das Video konnte nicht gespeichert werden.'
        : 'Das Bild konnte nicht gespeichert werden.'
    );
    return false;
  }
}

/**
 * Save a base64 image to the device gallery
 */
export async function saveImageToGallery(
  base64Data: string,
  /**
   * Name for the temp file the gallery asset is created from. Without it every
   * image is written as `.png`, which mislabels a JPEG or WebP export.
   */
  filename?: string
): Promise<boolean> {
  let fileUri: string;
  try {
    fileUri = filename
      ? await base64ToFileUri(base64Data, filename)
      : await base64ToFileUri(base64Data);
  } catch (error: unknown) {
    console.error('[ImageStudioService] saveImageToGallery error:', getErrorMessage(error));
    await alertAndWait('Fehler', 'Das Bild konnte nicht gespeichert werden.');
    return false;
  }

  const saved = await saveFileToGallery(fileUri, 'image/*');

  // Clean up temp file
  const file = new File(Paths.cache, fileUri.split('/').pop() || '');
  try {
    file.delete();
  } catch {
    // Ignore cleanup errors - file deletion is non-critical
  }
  return saved;
}
