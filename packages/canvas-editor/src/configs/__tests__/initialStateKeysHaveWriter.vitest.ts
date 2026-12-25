import { loadCanvasConfig } from '@ggraphic/editor/config';
import {
  pagePersistedStateKeys,
  pagePersistedStateKeysOf,
} from '@ggraphic/editor/internal/collab/pageElementStateKeys';
import { beforeAll, describe, expect, it } from 'vitest';

import { HOST_CALLBACK_KEYS } from '../../hostCallbackKeys';

import type { CanvasConfigId } from '../../templates/registry';

/**
 * Guard for the "kept edit gone after reload" class (#4248).
 *
 * A mounted page rebuilds from `pages[i].state` through `createInitialState`
 * — on reload, on a remote edit and in card renders. A key that function
 * reads back but that nothing writes into the page state is an edit the
 * editor shows and then forgets. A key has a writer when the router declares
 * its `on<Key>Change` for the template (HOST_CALLBACK_KEYS) or when the page
 * mints one (pagePersistedStateKeysOf(config.elements): the shared keys plus the
 * alt-text keys its pictures name).
 */

type CanvasConfigType = CanvasConfigId;

const TEMPLATES = Object.keys(HOST_CALLBACK_KEYS) as CanvasConfigType[];

/** Keys `createInitialState` reads that rightly have no page writer. */
const NOT_PERSISTED: Record<string, string> = {
  // The viewport, not the document.
  isDesktop: 'viewport flag',
  // A File object: cannot live in a Y.Map. Its object URL persists as currentImageSrc.
  backgroundImageFile: 'File object',
  // The seed alias of currentImageSrc (CanvasEditorRouter.buildInitialProps);
  // the edited image persists under currentImageSrc.
  imageSrc: 'seed alias of currentImageSrc',
};

/**
 * Keys a template reads back through a shared createInitialState although its
 * page has no element that writes them.
 */
const NOT_ON_THIS_PAGE: Partial<Record<CanvasConfigType, Record<string, string>>> = {
  // Freeform's read-back of the photo's alt text; the sticker drops the photo
  // element, so there is no photo to describe and no altKey to mint a writer.
  sticker: { currentImageAlt: 'no photo element' },
};

/**
 * Page keys ggraphic's own shell carries (the brand bindings and the template
 * origin and element groups): the host templates' createInitialState never
 * reads them, the page state does. Verify with a reload test in the app
 * before dropping an entry (stage 3 of the ggraphic switch).
 */
const SHELL_OWNED: Record<string, string> = {
  bind: 'brand bindings',
  brandScheme: 'brand bindings',
  brandStamp: 'brand bindings',
  templateRef: 'template origin',
  groups: 'element groups',
};

const configs = new Map<CanvasConfigType, Awaited<ReturnType<typeof loadCanvasConfig>>>();

beforeAll(async () => {
  for (const type of TEMPLATES) {
    configs.set(type, await loadCanvasConfig(type));
  }
}, 120_000);

function keysReadBy(type: CanvasConfigType): Set<string> {
  const read = new Set<string>();
  const props = new Proxy({} as Record<string, unknown>, {
    get(_target, key) {
      if (typeof key === 'string') read.add(key);
      return undefined;
    },
    has(_target, key) {
      if (typeof key === 'string') read.add(key);
      return false;
    },
  });
  configs.get(type)!.createInitialState(props);
  return read;
}

const hasWriter = (type: CanvasConfigType, key: string) =>
  HOST_CALLBACK_KEYS[type].includes(key) ||
  pagePersistedStateKeysOf(configs.get(type)!.elements).includes(key);

describe('every key createInitialState reads back has a writer', () => {
  it.each(TEMPLATES)('%s', (type) => {
    const orphans = [...keysReadBy(type)].filter(
      (key) =>
        !hasWriter(type, key) && !(key in NOT_PERSISTED) && !(key in (NOT_ON_THIS_PAGE[type] ?? {}))
    );
    expect(orphans).toEqual([]);
  });

  it('lists no NOT_ON_THIS_PAGE key that is unread or has a writer after all', () => {
    const dead = Object.entries(NOT_ON_THIS_PAGE).flatMap(([type, keys]) =>
      Object.keys(keys ?? {})
        .filter(
          (key) =>
            !keysReadBy(type as CanvasConfigType).has(key) ||
            hasWriter(type as CanvasConfigType, key)
        )
        .map((key) => `${type}:${key}`)
    );
    expect(dead).toEqual([]);
  });

  it('lists no NOT_PERSISTED key that is unread or has a writer after all', () => {
    const dead = Object.keys(NOT_PERSISTED).filter(
      (key) =>
        !TEMPLATES.some((type) => keysReadBy(type).has(key)) ||
        TEMPLATES.some((type) => hasWriter(type, key))
    );
    expect(dead).toEqual([]);
  });

  it('persists no key that no template reads back', () => {
    const unread = pagePersistedStateKeys().filter(
      (key) => !TEMPLATES.some((type) => keysReadBy(type).has(key)) && !(key in SHELL_OWNED)
    );
    expect(unread).toEqual([]);
  });
});

describe('the persisted background image is read back', () => {
  // The writer stores the edited image under currentImageSrc; a template that
  // only read the seed alias `imageSrc` dropped it on every remote edit.
  it.each(TEMPLATES.filter((type) => HOST_CALLBACK_KEYS[type].includes('currentImageSrc')))(
    '%s',
    (type) => {
      const state = configs.get(type)!.createInitialState({
        currentImageSrc: 'blob:edited',
      }) as Record<string, unknown>;
      expect(state.currentImageSrc).toBe('blob:edited');
    }
  );
});
