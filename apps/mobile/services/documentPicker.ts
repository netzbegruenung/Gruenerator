/**
 * Document Picker Service
 *
 * Reusable file picking and upload utilities for the mobile app.
 * Used by the chat document browser, the content picker and the Übersetzer.
 */

import { FILE_LIMITS, isSupportedFileType, isImageMimeType } from '@gruenerator/chat';
import {
  MAX_AUDIO_BYTES,
  MAX_AUDIO_MB,
  MAX_VIDEO_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_MB,
  type UploadOnlyResponse,
} from '@gruenerator/contracts';
import * as DocumentPicker from 'expo-document-picker';
import { File as ExpoFile } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';

import { getGlobalApiClient } from './api';

import type { CreateAttachment } from '@assistant-ui/react-native';

export interface PickedDocument {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
}

export interface UploadedDocument {
  id: string;
  title: string;
}

const DOCUMENT_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text',
];

/**
 * Pick a document using the native file picker.
 * @param types - MIME types to allow (defaults to chat-compatible types)
 * @returns The picked document, or null if cancelled
 */
export async function pickDocument(
  types: string[] = DOCUMENT_TYPES
): Promise<PickedDocument | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: types,
    copyToCacheDirectory: true,
  });

  if (result.canceled || !result.assets[0]) return null;

  const asset = result.assets[0];
  return {
    uri: asset.uri,
    name: asset.name,
    mimeType: asset.mimeType || 'application/octet-stream',
    size: asset.size || 0,
  };
}

export interface PickedRecording extends PickedDocument {
  /** Milliseconds; now where the system does not know it. */
  lastModified: number;
}

/** Deletes the copy the picker made; the original stays where it is. */
export function discardRecording({ uri }: Pick<PickedRecording, 'uri'>): void {
  const copy = new ExpoFile(uri);
  if (copy.exists) copy.delete();
}

/** Pick a recording, for example from the phone's own voice recorder. Null if cancelled or too big. */
export async function pickRecording(): Promise<PickedRecording | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['audio/*', 'video/*'],
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets[0]) return null;
  const { uri, name, mimeType = '', size = 0, lastModified } = result.assets[0];
  const isVideo = mimeType.startsWith('video/');
  if (size > (isVideo ? MAX_VIDEO_UPLOAD_BYTES : MAX_AUDIO_BYTES)) {
    discardRecording({ uri });
    const limit = isVideo ? `${MAX_VIDEO_UPLOAD_MB / 1024} GB` : `${MAX_AUDIO_MB} MB`;
    Alert.alert('Zu groß', `Die Datei darf höchstens ${limit} groß sein.`);
    return null;
  }
  return { uri, name, mimeType, size, lastModified };
}

/**
 * Pick several documents at once. Returns an empty list if cancelled.
 */
export async function pickDocuments(types: string[] = DOCUMENT_TYPES): Promise<PickedDocument[]> {
  const result = await DocumentPicker.getDocumentAsync({
    type: types,
    copyToCacheDirectory: true,
    multiple: true,
  });
  if (result.canceled) return [];
  return result.assets.map((asset) => ({
    uri: asset.uri,
    name: asset.name,
    mimeType: asset.mimeType || 'application/octet-stream',
    size: asset.size || 0,
  }));
}

/**
 * Normalize an expo-image-picker asset to a JPEG PickedDocument. iOS captures
 * HEIC/HEIF by default, which the chat backend rejects (only jpeg/png/webp) and
 * the vision path ignores — so we re-encode every picked image to JPEG via
 * expo-image-manipulator. This keeps the whole image pipeline on a format both
 * the frontend validator and the backend vision model accept.
 */
async function imageAssetToPickedDocument(
  asset: ImagePicker.ImagePickerAsset
): Promise<PickedDocument> {
  const jpeg = await ImageManipulator.manipulateAsync(asset.uri, [], {
    compress: 0.9,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  const baseName = (asset.fileName || `foto-${Date.now()}`).replace(/\.[^.]+$/, '');
  // The size of the CONVERTED file, not the asset's: `manipulateAsync` carries
  // no byte size, and falling back to `asset.fileSize` (undefined for camera
  // captures on Android) used to yield 0 — which passes the size check by
  // accident. `info.size` is the JPEG actually being attached.
  const info = new ExpoFile(jpeg.uri);
  return {
    uri: jpeg.uri,
    name: `${baseName}.jpg`,
    mimeType: 'image/jpeg',
    size: info.size ?? asset.fileSize ?? 0,
  };
}

/**
 * Pick an image from the photo library. Returns a PickedDocument (feed into
 * validatePickedDocument + pickedDocumentToAttachment), or null if cancelled/denied.
 */
export async function pickImageFromLibrary(): Promise<PickedDocument | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    Alert.alert('Zugriff verweigert', 'Bitte erlaube den Zugriff auf deine Fotos.');
    return null;
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.9,
  });
  if (result.canceled || !result.assets[0]) return null;
  return imageAssetToPickedDocument(result.assets[0]);
}

/**
 * Take a photo with the camera. Returns a PickedDocument, or null if
 * cancelled/denied.
 */
export async function takePhoto(): Promise<PickedDocument | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    Alert.alert('Zugriff verweigert', 'Bitte erlaube den Zugriff auf die Kamera.');
    return null;
  }
  const result = await ImagePicker.launchCameraAsync({ quality: 0.9 });
  if (result.canceled || !result.assets[0]) return null;
  return imageAssetToPickedDocument(result.assets[0]);
}

/**
 * Validate a picked document against chat file limits.
 * Shows an Alert on failure and returns false.
 */
export function validatePickedDocument(doc: PickedDocument): boolean {
  // The filename matters: `isSupportedFileType` accepts 25 text/code extensions
  // whose MIME type arrives as octet-stream or empty. Passing only the MIME type
  // rejected every `.md`, `.ts` or `.yml` the web composer accepts.
  if (!isSupportedFileType(doc.mimeType, doc.name)) {
    Alert.alert('Nicht unterstützt', `Dateityp "${doc.mimeType}" wird nicht unterstützt.`);
    return false;
  }

  if (doc.size > FILE_LIMITS.MAX_FILE_SIZE) {
    const maxMB = Math.round(FILE_LIMITS.MAX_FILE_SIZE / (1024 * 1024));
    Alert.alert('Zu groß', `Datei ist zu groß. Maximum: ${maxMB} MB.`);
    return false;
  }

  return true;
}

/**
 * Upload a picked document to the chat document store.
 * POSTs multipart/form-data to /documents/upload-manual.
 * @returns The created document's id and title, or null on error
 */
export async function uploadDocumentToChat(doc: PickedDocument): Promise<UploadedDocument | null> {
  try {
    const apiClient = getGlobalApiClient();
    const formData = new FormData();

    formData.append('document', {
      uri: doc.uri,
      name: doc.name,
      type: doc.mimeType,
    } as unknown as Blob);

    formData.append('title', doc.name);

    interface UploadResponse {
      success: boolean;
      data: { id: string; title?: string };
      message?: string;
    }
    const response = await apiClient.post<UploadResponse>('/documents/upload-manual', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
    });

    if (response.data.success) {
      return {
        id: response.data.data.id,
        title: response.data.data.title || doc.name,
      };
    }

    throw new Error(response.data.message || 'Upload fehlgeschlagen');
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Fehler beim Hochladen';
    Alert.alert('Upload fehlgeschlagen', message);
    return null;
  }
}

/**
 * POSTs the file to /documents/upload-only and throws on failure. With `groupId`
 * the server shares the document into that project in the same step (403 and a
 * server message if the person may not).
 */
export async function postDocumentOnly(
  doc: PickedDocument,
  groupId: string | null = null
): Promise<UploadedDocument> {
  const apiClient = getGlobalApiClient();
  const formData = new FormData();

  formData.append('document', {
    uri: doc.uri,
    name: doc.name,
    type: doc.mimeType,
  } as unknown as Blob);

  formData.append('title', doc.name);
  if (groupId) formData.append('groupId', groupId);

  // The route stays multipart and therefore outside ts-rest, but its answer is
  // `uploadOnlyResponseSchema` — derived here rather than transcribed, which
  // is how this copy came to declare `title` optional while the web copy had
  // it required.
  const response = await apiClient.post<UploadOnlyResponse>('/documents/upload-only', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 120000,
  });

  if (response.data.success) {
    return {
      id: response.data.data.id,
      title: response.data.data.title || doc.name,
    };
  }

  throw new Error(response.data.message || 'Upload fehlgeschlagen');
}

/**
 * Convert a picked document into a CreateAttachment for the AUI composer.
 * Reads the file to base64 and constructs the content parts.
 */
export async function pickedDocumentToAttachment(doc: PickedDocument): Promise<CreateAttachment> {
  // Use expo-file-system's native File class instead of Web APIs
  // (fetch → blob → FileReader chain is unreliable in Hermes/RN)
  const file = new ExpoFile(doc.uri);
  const base64 = await file.base64();

  const isImage = isImageMimeType(doc.mimeType);

  return {
    name: doc.name,
    type: isImage ? 'image' : 'document',
    contentType: doc.mimeType,
    content: isImage
      ? [{ type: 'image' as const, image: `data:${doc.mimeType};base64,${base64}` }]
      : [{ type: 'file' as const, data: base64, mimeType: doc.mimeType }],
  };
}

/**
 * Upload a file to the scanner text extraction endpoint.
 * POSTs multipart/form-data to /scanner/extract.
 * @returns Extracted text, file info, and page count
 */
export async function uploadDocumentToScanner(doc: PickedDocument): Promise<{
  text: string;
  pageCount: number;
  fileInfo: { name: string; size: number; mimeType: string };
} | null> {
  try {
    const apiClient = getGlobalApiClient();
    const formData = new FormData();

    formData.append('file', {
      uri: doc.uri,
      name: doc.name,
      type: doc.mimeType,
    } as unknown as Blob);

    interface ScannerExtractResponse {
      success: boolean;
      text?: string;
      pageCount?: number;
      fileInfo?: { originalname?: string; size?: number; mimetype?: string };
    }
    const response = await apiClient.post<ScannerExtractResponse>('/scanner/extract', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
    });

    if (response.data.success) {
      return {
        text: response.data.text ?? '',
        pageCount: response.data.pageCount ?? 0,
        fileInfo: {
          name: response.data.fileInfo?.originalname ?? doc.name,
          size: response.data.fileInfo?.size ?? doc.size,
          mimeType: response.data.fileInfo?.mimetype ?? doc.mimeType,
        },
      };
    }

    throw new Error('Textextraktion fehlgeschlagen');
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Fehler bei der Textextraktion';
    Alert.alert('Extraktion fehlgeschlagen', message);
    return null;
  }
}
