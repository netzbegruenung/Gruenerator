import { webAppDocsAdapter } from '../../docs/docsAdapter';

import { fitSignaturePaths } from './fitSignaturePaths';

import type { PdfSignature } from '@gruenerator/contracts';

/** What the dialog hands back; an image still has to be uploaded. */
export type SignatureResult =
  | { mode: 'drawn'; paths: number[][] }
  | { mode: 'typed'; text: string }
  | { mode: 'image'; file: File };

/** The drawing space of "Zeichnen" (300 x 100); stored paths are refit into the field box on save. */
export const SIGNATURE_SPACE = { width: 300, height: 100 } as const;
// PT Sans: the export draws a typed signature in PT Sans, so the preview and the PNG use it too.
export const SIGNATURE_FONT = '"PT Sans", Arial, sans-serif';

const PNG_SCALE = 2;

/** Renders drawn or typed signatures to a transparent PNG (3:1). */
export function renderSignaturePng(
  result: Extract<SignatureResult, { mode: 'drawn' | 'typed' }>
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = SIGNATURE_SPACE.width * PNG_SCALE;
  canvas.height = SIGNATURE_SPACE.height * PNG_SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('canvas unavailable'));
  ctx.scale(PNG_SCALE, PNG_SCALE);
  ctx.strokeStyle = '#000000';
  ctx.fillStyle = '#000000';
  if (result.mode === 'drawn') {
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const path of result.paths) {
      ctx.beginPath();
      for (let i = 0; i + 1 < path.length; i += 2) {
        if (i === 0) ctx.moveTo(path[i]!, path[i + 1]!);
        else ctx.lineTo(path[i]!, path[i + 1]!);
      }
      if (path.length === 2) ctx.lineTo(path[0]! + 0.1, path[1]!);
      ctx.stroke();
    }
  } else {
    ctx.font = `48px ${SIGNATURE_FONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(result.text, 8, SIGNATURE_SPACE.height / 2, SIGNATURE_SPACE.width - 16);
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('png failed'))), 'image/png')
  );
}

/** POST /api/pdf-documents/:id/images (multipart `file`) -> `imageId`. */
export async function uploadSignatureImage(documentId: string, file: Blob): Promise<string> {
  const body = new FormData();
  body.append('file', file, file instanceof File ? file.name : 'unterschrift.png');
  const response = await webAppDocsAdapter.fetch(
    `${webAppDocsAdapter.getApiBaseUrl()}/pdf-documents/${documentId}/images`,
    { method: 'POST', body }
  );
  if (!response.ok) throw new Error('upload failed');
  const data: unknown = await response.json();
  if (data && typeof data === 'object' && 'imageId' in data && typeof data.imageId === 'string') {
    return data.imageId;
  }
  throw new Error('upload failed');
}

/** The PNG for the signature tool, whatever the mode. */
export async function signatureToPng(result: SignatureResult): Promise<Blob> {
  return result.mode === 'image' ? result.file : renderSignaturePng(result);
}

/** The stored form for a signature field; an image is uploaded first. */
export async function signatureToStored(
  documentId: string,
  result: SignatureResult,
  box: { w: number; h: number }
): Promise<PdfSignature> {
  if (result.mode === 'image') {
    return { mode: 'image', imageId: await uploadSignatureImage(documentId, result.file) };
  }
  if (result.mode === 'drawn')
    return { mode: 'drawn', paths: fitSignaturePaths(result.paths, box) };
  return result;
}
