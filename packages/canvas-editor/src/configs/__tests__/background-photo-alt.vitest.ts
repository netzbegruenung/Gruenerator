import { loadCanvasConfig } from '@ggraphic/editor/config';
import { pictureAlt } from '@ggraphic/editor/internal/utils/layerLabels';
import { clearReplacedPictureAlts } from '@ggraphic/editor/internal/utils/pictureAltState';
import { BACKGROUND_IMAGE_NODE_ID } from '@ggraphic/editor/internal/utils/printImageInfo';
import { beforeAll, describe, expect, it } from 'vitest';

import { getBuiltinTemplate } from '../../templates/registry';
import { PHOTO_ALT_KEY } from '../photoAlt';

import type { CanvasElementConfig } from '@ggraphic/editor/config';

/**
 * The background photo of every template carries its alt text under
 * `currentImageAlt` (#6404). The vector PDF export reads it through the photo
 * element's `altKey` (`pictureAlt`) and writes the photo as a `/Figure` with
 * that `/Alt`; without it the photo stays an artifact.
 */

type CanvasConfigType = Parameters<typeof loadCanvasConfig>[0];

const TEMPLATES: CanvasConfigType[] = [
  'veranstaltung',
  'dreizeilen',
  'zitat',
  'info',
  'slider',
  'freeform',
  'zitat-at',
  'dreizeilen-overlay-at',
  'info-at',
  'freeform-at',
  'slider-at',
];

const ALT = 'Eine Radfahrerin auf einem neuen Radweg';

describe.each(TEMPLATES)('%s: the background photo has alt text', (type) => {
  let config: Awaited<ReturnType<typeof loadCanvasConfig>>;
  beforeAll(async () => {
    config = await loadCanvasConfig(type);
  }, 120_000);

  const photo = () => {
    const element = config.elements.find((e) => e.id === BACKGROUND_IMAGE_NODE_ID);
    if (!element) throw new Error(`${type}: no background photo`);
    return { id: element.id, type: 'element' as const, data: element as CanvasElementConfig };
  };

  it('names the alt key on the photo element, which the export reads', () => {
    expect(photo().data).toMatchObject({ altKey: PHOTO_ALT_KEY });
    expect(pictureAlt(photo(), { [PHOTO_ALT_KEY]: ALT })).toBe(ALT);
    expect(pictureAlt(photo(), { [PHOTO_ALT_KEY]: '  ' })).toBeNull();
  });

  it('keeps the alt text through createInitialState', () => {
    const state = config.createInitialState({
      currentImageSrc: 'https://example.org/foto.jpg',
      [PHOTO_ALT_KEY]: ALT,
    }) as Record<string, unknown>;
    expect(pictureAlt(photo(), state)).toBe(ALT);
  });

  // The editor blanks the text on any local edit that swaps the photo
  // (`clearReplacedPictureAlts`, the wrapper GenericCanvas puts around the
  // actions' setter), keyed on the element's srcKey/altKey. This runs the
  // template's own photo action through that wrapper.
  it('drops the alt text when the photo is replaced', () => {
    let state: Record<string, unknown> = {
      ...config.createInitialState({}),
      currentImageSrc: 'https://example.org/foto.jpg',
      [PHOTO_ALT_KEY]: ALT,
    };
    const history: Array<Record<string, unknown>> = [];
    const setState = (next: unknown) => {
      const merged =
        typeof next === 'function'
          ? (next as (s: typeof state) => typeof state)(state)
          : { ...state, ...(next as typeof state) };
      state = clearReplacedPictureAlts(config.elements, state, merged) as typeof state;
    };
    const saveToHistory = (entry: unknown) => history.push(entry as Record<string, unknown>);
    const actions = config.createActions(
      () => state as never,
      setState as never,
      saveToHistory as never,
      () => {},
      {}
    );
    const onImageChange = config.background?.(state as never, actions)?.onImageChange;
    if (!onImageChange) throw new Error(`${type}: no photo door`);
    onImageChange(
      new File(['x'], 'neu.jpg', { type: 'image/jpeg' }),
      'https://example.org/neu.jpg'
    );
    expect(state.currentImageSrc).toBe('https://example.org/neu.jpg');
    expect(pictureAlt(photo(), state)).toBeNull();
    // The editor restores a history entry as it is: an entry that shows the new
    // photo must not carry the old photo's text (a redo would bring it back).
    for (const entry of history) {
      if (entry.currentImageSrc === 'https://example.org/neu.jpg') {
        expect(pictureAlt(photo(), entry)).toBeNull();
      }
    }
  });
});

describe('the host seed', () => {
  it.each(['dreizeilen', 'zitat', 'freeform', 'veranstaltung'] as const)(
    '%s passes the alt text on to the editor',
    (type) => {
      const seeded = getBuiltinTemplate(type).seedProps?.({ [PHOTO_ALT_KEY]: ALT });
      expect(seeded?.[PHOTO_ALT_KEY]).toBe(ALT);
    }
  );
});
