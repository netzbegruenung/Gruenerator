import { parseSharepicChatProps, type SharepicVariant } from '@gruenerator/contracts';

import {
  composeCreatorSharepic,
  sharepicPhotoSrc,
} from '../../image-studio/freitext/composeForRender';
import { renderPreviews } from '../../image-studio/freitext/creatorRender';

/** Ein Entwurf nach dem anderen: Canvas und Schriften vertragen keine 24 gleichzeitigen Läufe. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Die erste Folie des Entwurfs als Vorschaubild (PNG-Data-URL), mit demselben
 * Composer und Renderer wie Chat und MCP-Widget. Dieses Modul wird nur per
 * dynamischem Import geladen, damit der Admin-Chunk den Canvas-Stack nicht zieht.
 */
export function renderFriendSharepic(variant: SharepicVariant): Promise<string> {
  const run = async (): Promise<string> => {
    const props = parseSharepicChatProps(variant.initialProps);
    if (!props) throw new Error('Keine lesbare Creator-Spec');
    const first = props.creatorSpec.slides[0];
    if (!first) throw new Error('Keine Folie');
    const composed = await composeCreatorSharepic(
      { ...props.creatorSpec, slides: [first], seitenzahl: undefined, pfeil: undefined },
      props.attributions.slice(0, 1),
      sharepicPhotoSrc(props.photos ?? [])
    );
    const images = await renderPreviews(composed);
    if (!images?.[0]) throw new Error('Vorschau nicht gerendert');
    return images[0];
  };
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}
