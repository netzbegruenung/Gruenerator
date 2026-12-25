import { parseSharepicChatProps, type SharepicVariant } from '@gruenerator/contracts';

import {
  composeCreatorSharepic,
  sharepicPhotoSrc,
} from '../../image-studio/freitext/composeForRender';
import { renderPreviews } from '../../image-studio/freitext/creatorRender';

const PREVIEW_WIDTH = 320;

/** Kleines JPEG statt Vollbild-PNG: 24 Karten halten sonst Megabytes als Data-URL. */
async function downscale(dataUrl: string): Promise<string> {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  const scale = Math.min(1, PREVIEW_WIDTH / image.naturalWidth);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.8);
}

/** Ein Entwurf nach dem anderen: Canvas und Schriften vertragen keine 24 gleichzeitigen Läufe. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Die erste Folie des Entwurfs als Vorschaubild (PNG-Data-URL), mit demselben
 * Composer und Renderer wie Chat und MCP-Widget. Dieses Modul wird nur per
 * dynamischem Import geladen, damit der Admin-Chunk den Canvas-Stack nicht zieht.
 */
export function renderFriendSharepic(
  variant: SharepicVariant,
  isCancelled: () => boolean = () => false
): Promise<string> {
  const run = async (): Promise<string> => {
    // Die Karte ist inzwischen weg: nicht mehr zeichnen.
    if (isCancelled()) throw new Error('abgebrochen');
    const props = parseSharepicChatProps(variant.initialProps);
    if (!props) throw new Error('Keine lesbare Creator-Spec');
    const first = props.creatorSpec.slides[0];
    if (!first) throw new Error('Keine Folie');
    // Nur die erste Folie, ohne Seitenzahl und Weiter-Pfeil des Karussells.
    const { seitenzahl: _seitenzahl, pfeil: _pfeil, ...spec } = props.creatorSpec;
    const composed = await composeCreatorSharepic(
      { ...spec, slides: [first] },
      props.attributions.slice(0, 1),
      sharepicPhotoSrc(props.photos ?? [])
    );
    const images = await renderPreviews(composed);
    if (!images?.[0]) throw new Error('Vorschau nicht gerendert');
    return downscale(images[0]);
  };
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}
