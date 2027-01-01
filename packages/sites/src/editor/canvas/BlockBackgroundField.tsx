import {
  type SiteBlockBackground,
  siteBlockBackgroundSchema,
  siteBlocksOf,
  type SupportedLocale,
} from '@gruenerator/contracts';
import { backgroundSwatch, blockOnPhoto } from '@gruenerator/sites-design';

import { useDraft, useDraftActions } from '../../draft/SiteDraftContext';
import { useSiteLocale } from '../../hooks/useSite';

const AUTO = 'auto';

/** Named after the colour each country paints: Austria has no cream, its "hell" is Hellgrün. */
const BACKGROUND_LABELS: Record<SupportedLocale, Record<SiteBlockBackground, string>> = {
  'de-DE': { weiss: 'Weiß', hell: 'Creme', dunkel: 'Dunkelgrün', leuchtend: 'Leuchtgrün' },
  'de-AT': { weiss: 'Weiß', hell: 'Hellgrün', dunkel: 'Dunkelgrün', leuchtend: 'Grün' },
};

/**
 * The colour choices of a block's background as dots: Automatisch, then the named colours. The
 * chosen one is also written out, so it never hangs on the colour alone.
 * Labelled by the "Hintergrund" heading of the surrounding field.
 */
export function BackgroundColorGroup({ blockId }: { blockId: string }) {
  const block = useDraft(
    (d) => siteBlocksOf(d.pages).find((entry) => entry.id === blockId) ?? null
  );
  const { setBlockField } = useDraftActions();
  const locale = useSiteLocale();
  if (!block) return null;
  const labelId = `${blockId}-background`;

  const value = block.background ?? AUTO;
  const nameOf = (option: SiteBlockBackground | typeof AUTO) =>
    option === AUTO ? 'Automatisch' : BACKGROUND_LABELS[locale][option];

  return (
    <div>
      <div role="radiogroup" aria-labelledby={labelId} className="-ms-1 flex flex-wrap gap-1">
        {([AUTO, ...siteBlockBackgroundSchema.options] as const).map((option) => (
          <label
            key={option}
            title={nameOf(option)}
            className="group flex size-11 cursor-pointer items-center justify-center rounded-full has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary-600"
          >
            <input
              type="radio"
              name={`${blockId}-background`}
              value={option}
              checked={value === option}
              aria-label={nameOf(option)}
              onChange={() =>
                setBlockField(blockId, block.type, { background: option === AUTO ? null : option })
              }
              className="sr-only"
            />
            <span
              aria-hidden="true"
              className="flex size-8 items-center justify-center rounded-full border border-grey-500 text-sm font-semibold text-foreground ring-offset-2 ring-offset-background-pure group-has-[:checked]:ring-2 group-has-[:checked]:ring-primary-600 dark:group-has-[:checked]:ring-primary-400"
              style={
                option === AUTO ? undefined : { backgroundColor: backgroundSwatch(option, locale) }
              }
            >
              {option === AUTO && 'A'}
            </span>
          </label>
        ))}
      </div>
      <p aria-hidden="true" className="m-0 mt-1 text-sm text-grey-600 dark:text-grey-400">
        {nameOf(value)}
      </p>
    </div>
  );
}

/**
 * The block's own background, over the colour variant. Left out while a photo is the background,
 * because a choice would change nothing on the page. The contact block is the exception: its
 * photo-or-colour control is the {@link ContactBackgroundField}, rendered once in the BlockForm.
 */
export function BlockBackgroundField({ blockId }: { blockId: string }) {
  const block = useDraft(
    (d) => siteBlocksOf(d.pages).find((entry) => entry.id === blockId) ?? null
  );
  if (!block || blockOnPhoto(block)) return null;
  const labelId = `${blockId}-background`;

  return (
    <div className="mt-md">
      <p id={labelId} className="mb-1.5 block text-sm font-medium text-foreground">
        Hintergrund
      </p>
      <BackgroundColorGroup blockId={blockId} />
    </div>
  );
}
