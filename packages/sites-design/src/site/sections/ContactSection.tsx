/** @jsxRuntime automatic @jsxImportSource react */
import { ContactLinks, contactEntries } from '../ContactLinks.js';
import {
  blockField,
  CONTAINER,
  editableText,
  type Placement,
  Section,
  type SectionContext,
  SectionHeading,
} from '../layout.js';
import { Placeholder } from '../Placeholder.js';
import { SiteImage } from '../SiteImage.js';

export function ContactSection({
  ctx,
  place,
}: {
  ctx: SectionContext;
  place: Placement<'contact'>;
}) {
  const { snapshot, copy } = ctx;
  const { anchor, block: contact } = place;
  const backdrop = contact.backgroundImageUrl;
  const title = contact.title.trim() || copy.contactDefault;
  const titleField = blockField(contact, 'title');
  const entries = contactEntries(snapshot, copy, ctx.edit !== null);
  return (
    <Section
      ctx={ctx}
      place={place}
      className="site:relative site:isolate site:overflow-hidden site:py-section"
    >
      {backdrop !== '' && (
        <>
          <SiteImage
            url={backdrop}
            slot="backdrop"
            field={blockField(contact, 'backgroundImageUrl')}
            focus={contact.backgroundFocus}
            className="site:absolute site:inset-0 site:-z-20"
          />
          <div
            aria-hidden="true"
            className="site:absolute site:inset-0 site:-z-10 site:bg-ground"
          />
        </>
      )}
      <div className={CONTAINER}>
        <div className="site:mb-8">
          <SectionHeading id={`${anchor}-titel`} field={titleField} bar={contact.headingBar}>
            {editableText(ctx, titleField, copy.contactDefault, title)}
          </SectionHeading>
        </div>
        {entries.length === 0 ? (
          <Placeholder field="contact_email" text={copy.emptyContact} mode={ctx.mode} />
        ) : (
          <ContactLinks entries={entries} />
        )}
      </div>
    </Section>
  );
}
