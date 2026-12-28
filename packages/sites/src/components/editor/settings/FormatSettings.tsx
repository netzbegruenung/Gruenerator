import {
  formatBlockTypes,
  patchSiteFormat,
  SITE_CARD_INTRO_MAX,
  SITE_FORMAT_TEXT_MAX,
  SITE_PHONE_MAX,
  SITE_TAGLINE_MAX,
  SITE_TITLE_MAX,
  siteBlocksOf,
  siteCardDesignSchema,
  siteLinksDesignSchema,
  type SiteCardFormat,
  type SiteFormat,
  type SiteFormatPatch,
  type SiteLinksFormat,
} from '@gruenerator/contracts';
import { cn, Input, Textarea } from '@gruenerator/ui';
import { useId, type ReactNode } from 'react';

import { useDraft, useDraftActions, useDraftReader } from '../../../draft/SiteDraftContext';
import { BlocksPanel } from '../../../editor/sidebar/BlocksPanel';
import { useFieldRegistry } from '../../../hooks/useFieldRegistry';
import { Field } from '../common/Field';
import { ImageUpload } from '../common/ImageUpload';
import { SocialLinksFields } from '../common/SocialLinksFields';
import { ActionsSectionEditor } from '../sections/ActionsSectionEditor';
import { ThemesSectionEditor } from '../sections/ThemesSectionEditor';

import { ArticleSourceField } from './ArticleSourceField';

const DESIGN_LABELS: Record<SiteFormat['design'], string> = {
  klar: 'Klar',
  plakat: 'Plakat',
  kacheln: 'Kacheln',
  karte: 'Karte',
  bild: 'Bild',
};

/** The panel of the fields here, as `focusPath` names it. */
const PANEL = 'settings';

function Heading({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h3 id={id} className="mt-0 mb-3 text-[15px] font-semibold text-grey-600 dark:text-grey-400">
      {children}
    </h3>
  );
}

function useFormatPatch() {
  const readDraft = useDraftReader();
  const { setField } = useDraftActions();
  return (patch: SiteFormatPatch) => {
    const patched = patchSiteFormat(readDraft().format, patch);
    if (patched.ok) setField('format', patched.format);
  };
}

function DesignPicker({ format }: { format: SiteFormat }) {
  const patch = useFormatPatch();
  const designs: readonly SiteFormat['design'][] =
    format.kind === 'links' ? siteLinksDesignSchema.options : siteCardDesignSchema.options;
  return (
    <section className="mb-6 px-1">
      <Heading id="settings-design">Design</Heading>
      <div role="radiogroup" aria-labelledby="settings-design" className="grid grid-cols-3 gap-2">
        {designs.map((design) => (
          <label
            key={design}
            className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-grey-200 bg-background-pure px-2 text-sm text-foreground has-[:checked]:border-primary-600 has-[:checked]:font-bold has-[:checked]:ring-1 has-[:checked]:ring-primary-600 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary-600 dark:border-grey-700 dark:has-[:checked]:border-primary-400 dark:has-[:checked]:ring-primary-400"
          >
            <input
              type="radio"
              name="site-design"
              value={design}
              checked={format.design === design}
              onChange={() => patch({ design })}
              className="sr-only"
            />
            {DESIGN_LABELS[design]}
          </label>
        ))}
      </div>
    </section>
  );
}

/** A business card's own two texts. */
function CardTexts({ format }: { format: SiteCardFormat }) {
  const { registerField, handleFieldFocus, handleFieldBlur } = useFieldRegistry();
  const patch = useFormatPatch();
  const id = useId();
  const intro = format.intro ?? '';
  const max = SITE_CARD_INTRO_MAX[format.design];
  // A draft keeps a longer text (another design may show it); publishing refuses it.
  const tooLong = intro.length > max;
  const address = format.address ?? '';
  const introPath = 'sections.format.intro';
  const addressPath = 'sections.format.address';
  return (
    <div className="px-1">
      <Field panel={PANEL} path={introPath} htmlFor={`${id}-intro`} label="Kurz über dich">
        <Textarea
          ref={(el) => registerField(introPath, el)}
          id={`${id}-intro`}
          value={intro}
          onChange={(e) => patch({ intro: e.target.value })}
          onFocus={() => handleFieldFocus(PANEL, introPath)}
          onBlur={handleFieldBlur}
          maxLength={SITE_FORMAT_TEXT_MAX}
          aria-invalid={tooLong}
          aria-describedby={cn(`${id}-count`, tooLong && `${id}-error`)}
        />
        <p id={`${id}-count`} className="mt-1 mb-0 text-xs text-grey-600 dark:text-grey-400">
          {intro.length} von {max} Zeichen
        </p>
        {tooLong && (
          <p id={`${id}-error`} className="mt-1 mb-0 text-sm text-red-700 dark:text-red-400">
            Beim Plakat höchstens {max} Zeichen
          </p>
        )}
      </Field>
      <Field panel={PANEL} path={addressPath} htmlFor={`${id}-address`} label="Adresse">
        <Input
          ref={(el) => registerField(addressPath, el)}
          id={`${id}-address`}
          value={address}
          onChange={(e) => patch({ address: e.target.value })}
          onFocus={() => handleFieldFocus(PANEL, addressPath)}
          onBlur={handleFieldBlur}
          maxLength={SITE_FORMAT_TEXT_MAX}
          aria-describedby={`${id}-address-hint`}
        />
        <p id={`${id}-address-hint`} className="mt-1 mb-0 text-xs text-grey-600 dark:text-grey-400">
          Steht öffentlich auf der Karte
        </p>
      </Field>
    </div>
  );
}

function TextField({
  path,
  label,
  type = 'text',
  maxLength,
}: {
  path: 'site_title' | 'tagline' | 'contact_phone' | 'contact_email';
  label: string;
  type?: 'text' | 'tel' | 'email';
  maxLength?: number;
}) {
  const { registerField, handleFieldFocus, handleFieldBlur } = useFieldRegistry();
  const { setField } = useDraftActions();
  const value = useDraft((d) => d[path]);
  const id = useId();
  return (
    <Field panel={PANEL} path={path} htmlFor={id} label={label}>
      <Input
        ref={(el) => registerField(path, el)}
        id={id}
        type={type}
        value={value}
        onChange={(e) => setField(path, e.target.value)}
        onFocus={() => handleFieldFocus(PANEL, path)}
        onBlur={handleFieldBlur}
        maxLength={maxLength}
      />
    </Field>
  );
}

/**
 * What a form says about its owner. A website edits this on the page; a form draws no fields
 * to edit there, so they are all here.
 */
function ProfileFields({ format }: { format: SiteFormat }) {
  const { setField } = useDraftActions();
  const image = useDraft((d) => d.profile_image);
  const focus = useDraft((d) => d.profileImageFocus ?? null);
  const labelId = useId();
  const contact = format.kind === 'card' || format.design === 'kacheln';
  return (
    <section className="mb-6 px-1">
      <Heading>Angaben</Heading>
      <TextField path="site_title" label="Name" maxLength={SITE_TITLE_MAX} />
      <TextField path="tagline" label="Funktion" maxLength={SITE_TAGLINE_MAX} />
      <Field panel={PANEL} path="profile_image" labelId={labelId} label="Foto">
        <ImageUpload
          labelledBy={labelId}
          value={image}
          onChange={(url) => setField('profile_image', url)}
          size="medium"
          focus={{
            value: focus,
            onChange: (next) => setField('profileImageFocus', next),
          }}
        />
      </Field>
      {contact && (
        <>
          <TextField path="contact_phone" label="Telefon" type="tel" maxLength={SITE_PHONE_MAX} />
          <TextField path="contact_email" label="E-Mail" type="email" />
        </>
      )}
      {format.kind === 'links' && format.design === 'kacheln' && (
        <SocialLinksFields blockId={PANEL} />
      )}
    </section>
  );
}

/** The blocks a link page draws, each with its form; a missing or hidden one can be added. */
function FormBlocks({ format }: { format: SiteFormat }) {
  const drawn = formatBlockTypes(format) ?? [];
  const blocks = useDraft((d) =>
    siteBlocksOf(d.pages)
      .filter((block) => !block.hidden && drawn.includes(block.type))
      .map((block) => `${block.type}:${block.id}`)
  );
  if (drawn.length === 0) return null;
  const present = blocks.map((entry) => entry.split(':') as [string, string]);
  const missing = drawn.some((type) => !present.some(([found]) => found === type));
  return (
    <div className="mb-6 px-1">
      {present.map(([type, id]) => (
        <section key={id} className="mb-4">
          <Heading>{type === 'actions' ? 'Links' : 'Meine Themen'}</Heading>
          {type === 'actions' ? (
            <ActionsSectionEditor blockId={id} />
          ) : (
            <ThemesSectionEditor blockId={id} />
          )}
        </section>
      ))}
      {missing && <BlocksPanel selectedBlockId={null} onAdded={() => {}} />}
    </div>
  );
}

function ArticleSource({ format, siteId }: { format: SiteLinksFormat; siteId: string }) {
  const patch = useFormatPatch();
  return <ArticleSourceField format={format} siteId={siteId} onChange={patch} />;
}

/** Everything the settings offer only for a link page or business card. */
export function FormatSettings({ format, siteId }: { format: SiteFormat; siteId: string }) {
  return (
    <>
      <DesignPicker format={format} />
      {format.kind === 'card' && <CardTexts format={format} />}
      {format.kind === 'links' && format.design !== 'kacheln' && (
        <ArticleSource format={format} siteId={siteId} />
      )}
      <ProfileFields format={format} />
      <FormBlocks format={format} />
    </>
  );
}
