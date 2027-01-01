/**
 * Ein Grünerator-Artefakt als Datei(en) — für das Ablegen in einem Wolke-Ordner.
 *
 * Eine Tür für Chat (`cloud_files` save_artifact) und MCP
 * (`wolke_dateien_write`). Es entsteht nichts Neues: Dokumente gehen durch
 * denselben Word-Export wie der Download (`generateDocxBuffer`), Designs und
 * Sharepics durch denselben Render-Dienst wie die Sharepic-Mail
 * (`renderCanvasDocument`, eine PNG je Seite), erzeugte PDFs und hochgeladene
 * Dateien werden als Original gelesen.
 *
 * Der Zugriff ist der der Leser: `readArtifactContent` bzw. `renderCanvasDocument`
 * liefern null für ein Artefakt, das die Person nicht sehen darf, und
 * hochgeladene Dateien nur die eigenen.
 */
import { readFile } from 'fs/promises';
import path from 'path';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { readArtifactContent } from '../../routes/chat/services/artifactReader.js';
import { resolveComputeAssetPath } from '../../routes/chat/services/computeAssetStorage.js';
import { generateDocxBuffer, sanitizeDocxFilename } from '../../routes/exports/docxController.js';
import { getCanvas } from '../canvas/canvasRepository.js';
import {
  CanvasRenderFailedError,
  CanvasRenderUnavailableError,
  renderCanvasDocument,
} from '../canvasRender/canvasRenderService.js';
import { resolveOriginalPath } from '../document-services/documentOriginals.js';

export const SAVABLE_ARTIFACT_KINDS = ['doc', 'canvas', 'pdf', 'file'] as const;
export type SavableArtifactKind = (typeof SAVABLE_ARTIFACT_KINDS)[number];

export interface ArtifactFile {
  name: string;
  buffer: Buffer;
  mimeType: string;
}

/** Kein Fehler im Ablauf, sondern eine Auskunft, die das Werkzeug weitergibt. */
export class ArtifactFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ArtifactFileError';
  }
}

const NOT_FOUND = 'Das Artefakt gibt es nicht, oder die Person darf es nicht lesen.';

async function documentTitle(id: string): Promise<string | null> {
  const rows = (await getPostgresInstance().query(
    `SELECT title FROM collaborative_documents
      WHERE id = $1 AND is_deleted = false AND deleted_at IS NULL`,
    [id]
  )) as { title: string | null }[];
  return rows[0]?.title ?? null;
}

async function docAsDocx(id: string, userId: string): Promise<ArtifactFile[]> {
  const markdown = await readArtifactContent({ id, kind: 'doc', userId });
  if (markdown === null) throw new ArtifactFileError(NOT_FOUND);
  const title = (await documentTitle(id)) || 'Dokument';
  return [
    {
      name: `${sanitizeDocxFilename(title)}.docx`,
      buffer: await generateDocxBuffer(markdown, title, undefined),
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    },
  ];
}

async function canvasAsPngs(id: string, userId: string): Promise<ArtifactFile[]> {
  const result = await getCanvas(id, userId);
  if (result.kind !== 'ok') throw new ArtifactFileError(NOT_FOUND);
  let pages: Awaited<ReturnType<typeof renderCanvasDocument>>;
  try {
    pages = await renderCanvasDocument(id, userId);
  } catch (err) {
    // Ohne Render-Dienst gibt es kein Bild; die Rohmeldung ist englisch und
    // landet sonst beim Modell bzw. bei der Person.
    if (err instanceof CanvasRenderUnavailableError || err instanceof CanvasRenderFailedError) {
      throw new ArtifactFileError(
        'Das Sharepic ließ sich gerade nicht als Bild erzeugen. Später noch einmal versuchen oder das PNG im Editor herunterladen.'
      );
    }
    throw err;
  }
  if (!pages?.length) throw new ArtifactFileError(NOT_FOUND);
  const base = sanitizeDocxFilename(result.canvas.title || 'Sharepic', 'Sharepic');
  return pages.map((buffer, i) => ({
    name: pages.length === 1 ? `${base}.png` : `${base}-${i + 1}.png`,
    buffer,
    mimeType: 'image/png',
  }));
}

async function generatedPdf(id: string, userId: string): Promise<ArtifactFile[]> {
  const filePath = resolveComputeAssetPath(userId, id);
  if (!filePath) throw new ArtifactFileError(NOT_FOUND);
  try {
    return [{ name: id, buffer: await readFile(filePath), mimeType: 'application/pdf' }];
  } catch {
    throw new ArtifactFileError('Das PDF ist nicht mehr vorhanden (erzeugte PDFs verfallen).');
  }
}

/** Eine eigene hochgeladene Datei im Original. Vor 11/2026 Hochgeladenes hat keins. */
async function uploadedOriginal(id: string, userId: string): Promise<ArtifactFile[]> {
  const rows = (await getPostgresInstance().query(
    `SELECT title, filename, file_path FROM documents
      WHERE id = $1::uuid AND user_id = $2::uuid AND deleted_at IS NULL`,
    [id, userId]
  )) as {
    title: string | null;
    filename: string | null;
    file_path: string | null;
  }[];
  const row = rows[0];
  if (!row) throw new ArtifactFileError(NOT_FOUND);
  const absolute = row.file_path ? resolveOriginalPath(row.file_path) : null;
  if (!absolute) {
    throw new ArtifactFileError(
      'Von dieser Datei ist kein Original gespeichert (nur ihr Text), sie lässt sich nicht ablegen.'
    );
  }
  const name = row.filename || `${row.title || 'Datei'}${path.extname(row.file_path ?? '')}`;
  return [
    {
      name,
      buffer: await readFile(absolute),
      mimeType: 'application/octet-stream',
    },
  ];
}

export async function artifactToFiles(
  userId: string,
  ref: { kind: SavableArtifactKind; id: string }
): Promise<ArtifactFile[]> {
  const id = ref.id.trim();
  if (!id) throw new ArtifactFileError('Es fehlt die id des Artefakts.');
  if (ref.kind === 'doc') return docAsDocx(id, userId);
  if (ref.kind === 'canvas') return canvasAsPngs(id, userId);
  if (ref.kind === 'pdf') return generatedPdf(id, userId);
  return uploadedOriginal(id, userId);
}
