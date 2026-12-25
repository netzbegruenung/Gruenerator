/** @jsxRuntime automatic @jsxImportSource react */
import {
  claimRuns,
  claimText,
  heroBackdrop,
  heroShowsClaim,
  isPhotoHeroLayout,
  type SiteClaim,
  type SiteClaimSize,
  stripGreeting,
} from '@gruenerator/contracts';

import { Fragment } from 'react';

import { backgroundGround } from '../../model/grounds.js';
import { SECTION_ANCHORS } from '../../model/visibility.js';
import {
  blockField,
  CONTAINER,
  editableText,
  PILL_LINK,
  type Placement,
  Section,
  type SectionContext,
} from '../layout.js';
import { PortraitPlaceholder } from '../PortraitPlaceholder.js';
import { SiteImage } from '../SiteImage.js';

type HeroProps = { ctx: SectionContext; place: Placement<'hero'> };

/** Party line, greeting with the name and tagline: the same in both layouts. Social links stand in the contact block. */
function HeroText({ ctx, place }: HeroProps) {
  const { snapshot, mode, copy } = ctx;
  const headingId = `${place.anchor}-titel`;
  // Legacy rows may already store the greeting in the title: never greet twice.
  const name = stripGreeting(snapshot.site_title.trim());
  const tagline = snapshot.tagline.trim();
  // Each line keeps its default text while the person has not written their own.
  const kickerField = blockField(place.block, 'kicker');
  const greetingField = blockField(place.block, 'greeting');
  const kicker = place.block.kicker?.trim() || copy.partyShort;
  const greeting = place.block.greeting?.trim() || copy.heroGreeting.trim();

  return (
    <>
      <p
        data-field={kickerField}
        data-default-text={ctx.edit ? '' : undefined}
        className="site:mb-5 site:text-small site:font-[700] site:tracking-[0.08em] site:uppercase"
      >
        {editableText(ctx, kickerField, copy.partyShort, kicker)}
      </p>
      {name === '' && mode === 'preview' && !ctx.edit ? (
        <h1
          id={headingId}
          data-field="site_title"
          data-empty=""
          className="site:rounded-card site:border-2 site:border-dashed site:border-current site:px-4 site:py-2 site:text-display site:text-heading"
        >
          {copy.emptyName}
        </h1>
      ) : (
        <h1
          id={headingId}
          className="site:text-display site:text-heading site:hyphens-manual site:wrap-anywhere"
        >
          {ctx.edit ? (
            <>
              <span data-field={greetingField} data-default-text="">
                {ctx.edit.text(greetingField, copy.heroGreeting.trim())}
              </span>{' '}
            </>
          ) : (
            `${greeting} `
          )}
          <span data-field="site_title">
            {editableText(ctx, 'site_title', copy.emptyName, name)}
          </span>
          !
        </h1>
      )}
      {(tagline !== '' || ctx.edit) && (
        <p
          data-field="tagline"
          className="site:mt-6 site:max-w-[32ch] site:text-lead site:wrap-anywhere"
        >
          {editableText(ctx, 'tagline', copy.editTagline, tagline)}
        </p>
      )}
    </>
  );
}

export function HeroSection(props: HeroProps) {
  return isPhotoHeroLayout(props.place.block.layout) ? (
    <PhotoHero {...props} />
  ) : (
    <PortraitHero {...props} />
  );
}

/** The join block if the page shows one, else the contact, else nothing to point at. */
function actionTarget(ctx: SectionContext): string | null {
  for (const type of ['actions', 'contact'] as const) {
    const href = `#${SECTION_ANCHORS[type]}`;
    if (ctx.liveAnchors.includes(href)) return href;
  }
  return null;
}

/**
 * A short claim keeps to two lines (over an own portrait, on the card and on the bars): at most
 * this many characters a line, over a portrait also set smaller the longer it is
 * (`autoLineSize`), so a full claim still fits.
 */
const SITE_SHORT_CLAIM_MAX = 48;

/** The sizes a person can pick per line; absent means automatic. */
const CLAIM_LINE_SIZES: Record<SiteClaimSize, string> = {
  klein: 'site:text-h2',
  mittel: 'site:text-banner',
  gross: 'site:text-display',
};

type HeroLayout = Placement<'hero'>['block']['layout'];

/**
 * A line's automatic size: scaled to its length over a portrait (up to 30 characters fit two lines
 * at banner size, the rest at the h2 size); on the card and the bars the first line at banner
 * size and the second a step smaller, as a line under it; on the full photo display size.
 */
function autoLineSize(
  claim: SiteClaim | undefined,
  layout: HeroLayout,
  onPortrait: boolean,
  index: number
): string {
  if (onPortrait) return claimText(claim).length <= 30 ? 'site:text-banner' : 'site:text-h2';
  if (layout === 'karte' || layout === 'balken') {
    return index === 0 ? 'site:text-banner' : 'site:text-h2';
  }
  return 'site:text-display';
}

/**
 * The bars behind the claim lines (`balken`): one per line and per wrapped row
 * (`box-decoration-clone`), the first on the deep green, the second on the light ground. The line
 * height leaves a gap between the rows of one line.
 */
const BAR =
  'site:bg-[var(--site-color-ground)] site:px-[0.3em] site:py-[0.08em] site:leading-[1.32] site:box-decoration-clone';

const HERO_BUTTON = `${PILL_LINK} site:bg-action site:px-6 site:font-[700] site:text-action-ink`;

type ClaimLine = {
  field: string;
  claim: SiteClaim | undefined;
  size: SiteClaimSize | undefined;
  placeholder: string;
};

/** A claim line as the editor's field or as text with its highlighted words. */
function claimLineContent(ctx: SectionContext, line: ClaimLine, maxLength: number | undefined) {
  return ctx.edit
    ? ctx.edit.richText(line.field, line.placeholder, maxLength)
    : claimRuns(line.claim).map((run, i) =>
        run.highlight ? (
          <span key={i} data-highlight="" className="site:text-accent">
            {run.text}
          </span>
        ) : (
          run.text
        )
      );
}

/**
 * The claim and one action: the hero text once a claim is set (the name moves to the header).
 * The two claim lines stand apart, each at its own size (`claimSize`, `claim2Size`). Over an own
 * portrait and on the card the claim keeps to two lines; there and on the bars it goes without
 * the action, so the photo stays free. The editor shows the whole text while it is being written.
 */
function ClaimText({ ctx, place, onPortrait }: HeroProps & { onPortrait: boolean }) {
  const { block } = place;
  const href = actionTarget(ctx);
  const labelField = blockField(block, 'buttonLabel');
  const label = block.buttonLabel?.trim() || ctx.copy.claimAction;
  const lines: ClaimLine[] = [
    {
      field: `blocks.${block.id}.claim`,
      claim: block.claim,
      size: block.claimSize,
      placeholder: ctx.copy.editClaim,
    },
    {
      field: `blocks.${block.id}.claim2`,
      claim: block.claim2,
      size: block.claim2Size,
      placeholder: ctx.copy.editClaim2,
    },
  ];
  const bars = block.layout === 'balken';
  const short = onPortrait || block.layout === 'karte';
  const action = !short && !bars;
  // A written line shows; the editor keeps both, so the second can be written in place.
  const shown = lines.filter((line) => claimText(line.claim) !== '' || ctx.edit);
  const maxLength = short || bars ? SITE_SHORT_CLAIM_MAX : undefined;
  // A short claim keeps to two lines in all: one each once both are written. Each line clamps
  // itself, a clamp on the heading does not reach into block children.
  const written = lines.filter((line) => claimText(line.claim) !== '').length;
  // The height cap clips the editor's nested field, which the clamp alone leaves standing.
  const clamp = short
    ? written > 1
      ? 'site:line-clamp-1 site:max-h-[1lh] site:focus-within:line-clamp-none site:focus-within:max-h-none'
      : 'site:line-clamp-2 site:max-h-[2lh] site:focus-within:line-clamp-none site:focus-within:max-h-none'
    : '';
  return (
    <div className="site:flex site:flex-col site:items-start site:gap-8">
      <h1
        id={`${place.anchor}-titel`}
        className={`site:w-full site:text-heading site:hyphens-manual site:wrap-anywhere ${
          bars ? 'site:flex site:flex-col site:items-start site:gap-3' : ''
        }`}
      >
        {shown.map((line, i) => {
          const size = line.size
            ? CLAIM_LINE_SIZES[line.size]
            : autoLineSize(line.claim, block.layout, onPortrait, i);
          const content = claimLineContent(ctx, line, maxLength);
          return (
            <Fragment key={line.field}>
              {i > 0 && !bars ? ' ' : null}
              {bars ? (
                // Each line its own bar: the span stays inline, so a wrapped row gets one too.
                <span className={size}>
                  <span
                    data-field={line.field}
                    data-ground={i === 0 ? 'deep' : backgroundGround('hell', ctx.snapshot.locale)}
                    // The editor's field is a block: there the bar wraps it as one box.
                    className={`${BAR} site:text-heading ${ctx.edit ? 'site:inline-block' : ''}`}
                  >
                    {content}
                  </span>
                </span>
              ) : (
                <span
                  data-field={line.field}
                  // The clamp's -webkit-box is a block of its own; `block` would undo it.
                  className={[clamp || 'site:block', size].join(' ')}
                >
                  {content}
                </span>
              )}
            </Fragment>
          );
        })}
      </h1>
      {!action ? null : ctx.edit ? (
        <span data-field={labelField} data-default-text="" className={HERO_BUTTON}>
          {ctx.edit.text(labelField, ctx.copy.claimAction)}
        </span>
      ) : (
        href !== null && (
          <a href={href} className={HERO_BUTTON}>
            {label}
          </a>
        )
      )}
    </div>
  );
}

/**
 * The darkening behind text on the full photo (`.site-hero-scrim` in base.css): from the left edge
 * to the end of the text, at the alpha the text size needs on a white photo
 * (`photoContrast.vitest.ts`), easing out to the right and upwards so the rest of the photo stays
 * bright. It hangs off the text block (which must be `relative`), the hero's `overflow-hidden`
 * clips it.
 */
function TextScrim({ large }: { large: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`site-hero-scrim site:absolute site:-top-40 site:bottom-[-100vh] site:-right-80 site:left-[-100vw] site:-z-10 ${
        // The claim is large text (3:1); greeting and tagline include body text (4.5:1).
        large
          ? 'site:[--site-hero-scrim-alpha:var(--site-hero-scrim-large)]'
          : 'site:[--site-hero-scrim-alpha:var(--site-hero-scrim-text)]'
      }`}
    />
  );
}

/**
 * A head filled by the photo, with the text at the bottom. The site header lies over the photo
 * (`SiteHeader` `overPhoto`), so the top padding clears the header and the dark band under it
 * (160 % of the header: at least 80 px on phones, 112 px from md, `HEADER_OVER_PHOTO`). Without that a long
 * claim or a short window pushes the text up under the band.
 */
const PHOTO_HERO =
  'site:relative site:isolate site:bg-[var(--site-palette-deeper)] site:flex site:min-h-[min(88svh,56rem)] site:items-end site:overflow-hidden site:pt-[calc(var(--site-spacing-hero)+8rem)] site:md:pt-[calc(var(--site-spacing-hero)+11.25rem)]';

/**
 * The full-photo heads: the portrait (or the stock photo in its place) fills the head, the text
 * sits at the bottom left. The text is the claim when there is one, else greeting and tagline.
 * - `vollbild`: the text on the photo over a `TextScrim`.
 * - `karte`: the text on a light card whose lower part reaches into a white band under the photo
 *   (`CardBand`), so the card bridges photo and page.
 * - `balken`: each claim line on a bar of its own (`BAR`); without a claim, greeting and tagline
 *   over the scrim.
 */
function PhotoHero({ ctx, place }: HeroProps) {
  const { snapshot } = ctx;
  const { layout } = place.block;
  const focus = snapshot.sections.profileImageFocus;
  const claim = heroShowsClaim(place.block);
  // An own portrait on the full photo: the text sits low and short, off the face.
  const onPortrait = layout === 'vollbild' && snapshot.profile_image !== '';
  const text = claim ? (
    <ClaimText ctx={ctx} place={place} onPortrait={onPortrait} />
  ) : (
    <HeroText ctx={ctx} place={place} />
  );
  const card = layout === 'karte';
  // Under the card the next block's own top padding is the gap: the band joins it seamlessly.
  // On a phone the card takes the width, so a strip below keeps the photo credit off it.
  const padding = card
    ? 'site:pb-8 site:md:pb-0'
    : onPortrait
      ? 'site:pb-10 site:md:pb-12'
      : 'site:pb-section';

  return (
    // The deeper green under the photo keeps the white text readable while the photo loads.
    <Section ctx={ctx} place={place} className={`${PHOTO_HERO} ${padding}`}>
      <SiteImage
        url={heroBackdrop(snapshot.profile_image)}
        slot="heroBackdrop"
        field="profile_image"
        focus={focus}
        // A portrait cut to a wide frame keeps the face: without a chosen point, aim high. Under
        // the card the photo stays at z-index auto, so the band covers it and its credit (z 1)
        // still lies on top.
        className={`site:absolute site:inset-0 ${card ? '' : 'site:-z-20'} ${
          focus ? '' : 'site:[&_img]:object-[50%_20%]'
        }`}
      />
      {/* The same edge as the header over the photo: the full width with the side gutter. */}
      <div className="site:w-full site:px-gutter">
        {card ? (
          <div className="site:relative site:max-w-[40rem] site:min-w-0">
            <CardBand />
            <div
              data-ground={backgroundGround('hell', snapshot.locale)}
              className="site:relative site:bg-[var(--site-color-ground)] site:px-7 site:py-8 site:md:px-12 site:md:py-11"
            >
              {text}
            </div>
          </div>
        ) : (
          <div className="site:relative site:max-w-[40rem] site:min-w-0">
            {!(layout === 'balken' && claim) && <TextScrim large={claim} />}
            {text}
          </div>
        )}
      </div>
    </Section>
  );
}

/**
 * The white band under the photo of the card head: from 65 % down the card to the bottom of the
 * hero, the full width (the hero's `overflow-hidden` clips it). It hangs off the card, so it
 * follows the card's height; the photo shows above it, the card's lower part stands on it.
 */
function CardBand() {
  return (
    <div
      aria-hidden="true"
      data-ground="paper"
      className="site:absolute site:top-[65%] site:right-[-100vw] site:bottom-[-100vh] site:left-[-100vw] site:bg-[var(--site-color-ground)]"
    />
  );
}

function PortraitHero({ ctx, place }: HeroProps) {
  const { snapshot, mode } = ctx;

  return (
    <Section ctx={ctx} place={place} className="site:pt-hero site:pb-section">
      <div
        className={`${CONTAINER} site:grid site:items-center site:gap-x-12 site:gap-y-10 site:md:grid-cols-[7fr_5fr]`}
      >
        <div className="site:min-w-0 site:md:col-start-1 site:md:row-start-1">
          <HeroText ctx={ctx} place={place} />
        </div>

        <div className="site:relative site:order-first site:md:order-none site:md:col-start-2 site:md:row-start-1">
          {snapshot.profile_image !== '' ? (
            <SiteImage
              url={snapshot.profile_image}
              slot="portrait"
              field="profile_image"
              focus={snapshot.sections.profileImageFocus}
              className="site:relative site:aspect-[4/5] site:max-h-[70svh] site:w-full site:md:max-h-none"
            />
          ) : (
            <div
              data-field="profile_image"
              {...(mode === 'preview' ? { 'data-empty': '' } : {})}
              className="site:relative"
            >
              <PortraitPlaceholder className="site:aspect-[4/5] site:max-h-[70svh] site:w-full site:md:max-h-none" />
            </div>
          )}
        </div>
      </div>
    </Section>
  );
}
