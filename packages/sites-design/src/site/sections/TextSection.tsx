/** @jsxRuntime automatic @jsxImportSource react */
import { isRichTextDocEmpty } from '@gruenerator/contracts';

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
import { SiteRichText } from '../SiteRichText.js';

/**
 * A longer text: optional heading, a lead, then the body in a reading column. Germany sets the
 * lead wide above the narrower body, as gruene.de articles do; Austria centres heading and lead.
 * With a picture, lead and body sit beside it from tablet width up (left or right) and the
 * centring falls away; on a phone the picture follows the text.
 */
export function TextSection({ ctx, place }: { ctx: SectionContext; place: Placement<'text'> }) {
  const { copy } = ctx;
  const { anchor, block } = place;
  const at = ctx.snapshot.locale === 'de-AT';
  const title = block.title.trim();
  const lead = block.lead.trim();
  const content = isRichTextDocEmpty(block.content) ? null : block.content;
  const titleField = blockField(block, 'title');
  const leadField = blockField(block, 'lead');
  const contentField = blockField(block, 'content');
  const imageUrl = block.imageUrl ?? '';
  const withImage = imageUrl !== '';
  const imageLeft = block.imagePosition === 'links';
  const centred = at && !withImage;
  const align = at ? 'site:mx-auto site:text-center' : '';

  // A function, not a value: the edit slots run in page order, heading first.
  const body = () => (
    <>
      {(lead || ctx.edit) && (
        <p
          data-field={leadField}
          className={`site:max-w-[52rem] site:text-lead ${at ? `${centred ? align : ''} site:text-heading` : ''}`}
        >
          {editableText(ctx, leadField, copy.editLead, lead)}
        </p>
      )}
      <div className={centred ? 'site:mx-auto site:w-full site:max-w-prose' : ''}>
        {ctx.edit ? (
          <div
            data-rich-text=""
            data-field={contentField}
            className="site:max-w-prose site:hyphens-auto"
          >
            {ctx.edit.richText(contentField, copy.emptyText)}
          </div>
        ) : content ? (
          <SiteRichText content={content} headingOffset={1} field={contentField} />
        ) : (
          !lead && <Placeholder field={contentField} text={copy.emptyText} mode={ctx.mode} />
        )}
      </div>
    </>
  );

  return (
    <Section ctx={ctx} place={place} className="site:py-section">
      <div className={`${CONTAINER} site:flex site:flex-col site:gap-8`}>
        {title || ctx.edit ? (
          <div className={`site:max-w-[52rem] ${align}`}>
            <SectionHeading
              id={`${anchor}-titel`}
              field={titleField}
              bar={block.headingBar}
              center={at}
            >
              {editableText(ctx, titleField, copy.editTextTitle, title)}
            </SectionHeading>
          </div>
        ) : (
          <h2 id={`${anchor}-titel`} className="site:sr-only">
            {copy.textDefault}
          </h2>
        )}
        {withImage ? (
          <div
            className={`site:grid site:gap-8 site:md:items-start site:lg:gap-12 ${imageLeft ? 'site:md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]' : 'site:md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'}`}
          >
            <div
              className={`site:flex site:flex-col site:gap-8 ${imageLeft ? 'site:md:order-2' : ''}`}
            >
              {body()}
            </div>
            <SiteImage
              url={imageUrl}
              slot="aside"
              field={blockField(block, 'imageUrl')}
              focus={block.imageFocus}
              className={`site:aspect-[4/3] site:rounded-card ${imageLeft ? 'site:md:order-1' : ''}`}
            />
          </div>
        ) : (
          body()
        )}
      </div>
    </Section>
  );
}
