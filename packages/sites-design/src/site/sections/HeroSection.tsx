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
 * The claim over an own portrait keeps to two lines: at most this many characters a line, and
 * set smaller the longer it is (`autoLineSize`), so a full claim still fits.
 */
const SITE_PORTRAIT_CLAIM_MAX = 48;

/** The sizes a person can pick per line; absent means automatic. */
const CLAIM_LINE_SIZES: Record<SiteClaimSize, string> = {
  klein: 'site:text-h2',
  mittel: 'site:text-banner',
  gross: 'site:text-display',
};

/**
 * A line's automatic size: smaller on the narrow card, scaled to its length over a portrait (up
 * to 30 characters fit two lines at banner size, the rest at the h2 size).
 */
function autoLineSize(
  claim: SiteClaim | undefined,
  layout: Placement<'hero'>['block']['layout'],
  onPortrait: boolean
): string {
  if (onPortrait) return claimText(claim).length <= 30 ? 'site:text-banner' : 'site:text-h2';
  // The card is narrower than the photo: a smaller size keeps long words on one line.
  return layout === 'karte' ? 'site:text-banner' : 'site:text-display';
}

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
 * On the full photo the two claim lines stand apart, each at its own size (`claimSize`,
 * `claim2Size`); on the card they run on at one size. Over an own portrait the claim keeps to two
 * lines and goes without the action, so the face stays free; the editor shows the whole text
 * while it is being written.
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
  const apart = block.layout !== 'karte';
  // A written line shows; the editor keeps the first and, on the full photo, offers the second.
  const shown = lines.filter(
    (line, i) => claimText(line.claim) !== '' || (ctx.edit && (i === 0 || apart))
  );
  const maxLength = onPortrait ? SITE_PORTRAIT_CLAIM_MAX : undefined;
  // Over a portrait the claim keeps to two lines in all: one each once both are written. Each
  // line clamps itself, a clamp on the heading does not reach into block children.
  const written = lines.filter((line) => claimText(line.claim) !== '').length;
  // The height cap clips the editor's nested field, which the clamp alone leaves standing.
  const clamp = onPortrait
    ? written > 1
      ? 'site:line-clamp-1 site:max-h-[1lh] site:focus-within:line-clamp-none site:focus-within:max-h-none'
      : 'site:line-clamp-2 site:max-h-[2lh] site:focus-within:line-clamp-none site:focus-within:max-h-none'
    : '';
  return (
    <div className="site:flex site:flex-col site:items-start site:gap-8">
      <h1
        id={`${place.anchor}-titel`}
        className={`site:w-full site:text-heading site:hyphens-manual site:wrap-anywhere ${
          apart ? '' : autoLineSize(block.claim, block.layout, onPortrait)
        }`}
      >
        {shown.map((line, i) => (
          <Fragment key={line.field}>
            {i > 0 ? ' ' : null}
            <span
              data-field={line.field}
              className={
                apart
                  ? [
                      // The clamp's -webkit-box is a block of its own; `block` would undo it.
                      clamp || 'site:block',
                      line.size
                        ? CLAIM_LINE_SIZES[line.size]
                        : autoLineSize(line.claim, block.layout, onPortrait),
                    ]
                      .filter(Boolean)
                      .join(' ')
                  : undefined
              }
            >
              {claimLineContent(ctx, line, maxLength)}
            </span>
          </Fragment>
        ))}
      </h1>
      {onPortrait ? null : ctx.edit ? (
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
 * Vollbild and Karte: the portrait (or the stock photo in its place) fills the head. `vollbild`
 * sets the text on the photo over a `TextScrim`, `karte` on a deep green card at the bottom left.
 * The text is the claim when there is one, else greeting and tagline.
 */
function PhotoHero({ ctx, place }: HeroProps) {
  const { snapshot } = ctx;
  const focus = snapshot.sections.profileImageFocus;
  const claim = heroShowsClaim(place.block);
  // An own portrait on the full photo: the text sits low and short, off the face.
  const onPortrait = place.block.layout === 'vollbild' && snapshot.profile_image !== '';
  const text = claim ? (
    <ClaimText ctx={ctx} place={place} onPortrait={onPortrait} />
  ) : (
    <HeroText ctx={ctx} place={place} />
  );

  return (
    // The deeper green under the photo keeps the white text readable while the photo loads.
    <Section
      ctx={ctx}
      place={place}
      className={`${PHOTO_HERO} ${onPortrait ? 'site:pb-10 site:md:pb-12' : 'site:pb-section'}`}
    >
      <SiteImage
        url={heroBackdrop(snapshot.profile_image)}
        slot="heroBackdrop"
        field="profile_image"
        focus={focus}
        // A portrait cut to a wide frame keeps the face: without a chosen point, aim high.
        className={`site:absolute site:inset-0 site:-z-20 ${focus ? '' : 'site:[&_img]:object-[50%_20%]'}`}
      />
      {/* The same edge as the header over the photo: the full width with the side gutter. */}
      <div className="site:w-full site:px-gutter">
        {place.block.layout === 'karte' ? (
          <div
            data-ground="deep"
            className="site:max-w-[38rem] site:min-w-0 site:bg-[var(--site-color-ground)] site:px-8 site:py-10 site:md:px-13 site:md:py-12"
          >
            {text}
          </div>
        ) : (
          <div className="site:relative site:max-w-[40rem] site:min-w-0">
            <TextScrim large={claim} />
            {text}
          </div>
        )}
      </div>
    </Section>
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
