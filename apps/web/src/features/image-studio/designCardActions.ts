import './canvasHost';
import { resizePageState } from '@ggraphic/editor/page';
import { getCanvasFormat } from '@ggraphic/editor/templates';
import { type CanvasDocument, type SharepicFormat } from '@gruenerator/contracts';
import { downloadBlob } from '@gruenerator/shared';
import { slugifyName } from '@gruenerator/shared/utils';
import { type QueryClient } from '@tanstack/react-query';

import { mintCanvasFromImageUrl } from './bild-editor-v2/canvasHandoff';
import { canvasQueryOptions, seedCanvasQuery } from './canvasQuery';
import { loadCanvasPages } from './eigeneVorlagen';
import { renderSharepicToImage } from './renderSharepicToImage';
import { createCopyInSize, recomposeInSize } from './WebCanvasEditorProvider';

/**
 * What a design card in the Studio can do without opening the editor. Loaded
 * on the first click: the renderer pulls in the sharepic composer.
 */

interface Design {
  id: string;
  title: string;
  format?: string | null;
}

/** Every page as a PNG: one file for a single page, a ZIP for more. */
export async function downloadDesign(design: Design): Promise<void> {
  const pages = await loadCanvasPages(design.id);
  const images: string[] = [];
  for (const page of pages) {
    const image = await renderSharepicToImage(page.configId, page.state, {
      ...(design.format ? { formatId: design.format } : {}),
    });
    if (!image) throw new Error('a page could not be rendered');
    images.push(image);
  }
  const name = slugifyName(design.title, 'design');
  if (images.length === 1) {
    await downloadBlob(await (await fetch(images[0]!)).blob(), `${name}.png`);
    return;
  }
  const { zipPageImages } = await import('@gruenerator/canvas-editor/zip');
  await downloadBlob(zipPageImages(images), `${name}.zip`);
}

/**
 * „Größe ändern" from the card: a copy of the design laid out for `formatId`,
 * the same way the editor's „Kopieren & Größe ändern" builds it (generic
 * scaling, decks of the creator composed afresh). The original stays.
 */
export async function copyDesignInSize(
  queryClient: QueryClient,
  design: Design,
  formatId: SharepicFormat
): Promise<CanvasDocument> {
  const from = design.format ? getCanvasFormat(design.format) : null;
  const to = getCanvasFormat(formatId);
  if (!from || !to) throw new Error(`unknown canvas format: ${design.format} → ${formatId}`);
  const scaled = (await loadCanvasPages(design.id)).map((page, i) => ({
    id: `page-${i}`,
    configId: page.configId,
    state: resizePageState(page.state, from, to),
  }));
  const pages = (await recomposeInSize(scaled, formatId)) ?? scaled;
  const copy = await createCopyInSize(pages, formatId, design.title);
  seedCanvasQuery(queryClient, copy);
  return copy;
}

/** The stored document, which „Als Vorlage speichern" renders its preview from. */
export function loadDesign(queryClient: QueryClient, id: string): Promise<CanvasDocument> {
  return queryClient.fetchQuery(canvasQueryOptions(id));
}

/** A new 4:5 design with a Mediathek image as its background. */
export async function openImageAsDesign(
  queryClient: QueryClient,
  image: { shareToken: string; title: string }
): Promise<CanvasDocument> {
  const canvas = await mintCanvasFromImageUrl(
    `/api/share/${image.shareToken}/download`,
    image.title
  );
  seedCanvasQuery(queryClient, canvas);
  return canvas;
}
