/** @jsxRuntime automatic @jsxImportSource react */
import {
  blockField,
  CONTAINER,
  editableText,
  type Placement,
  Section,
  type SectionContext,
} from '../layout.js';

const BUTTON =
  'site:inline-flex site:min-h-11 site:items-center site:rounded-pill site:bg-action site:px-6 site:font-[700] site:text-action-ink site:underline-offset-4 site:hover:underline';

/**
 * A colour band over the full width: one large line, one sentence, one button. gruene.at puts it
 * between most sections (newsletter, donations, joining in).
 */
export function CalloutSection({
  ctx,
  place,
}: {
  ctx: SectionContext;
  place: Placement<'callout'>;
}) {
  const { copy } = ctx;
  const { anchor, block } = place;
  const title = block.title.trim();
  const text = block.text.trim();
  const label = block.buttonLabel.trim();
  const link = ctx.resolveLink(block.buttonUrl);
  const titleField = blockField(block, 'title');
  const textField = blockField(block, 'text');
  const labelField = blockField(block, 'buttonLabel');

  return (
    <Section ctx={ctx} place={place} className="site:py-section">
      <div
        className={`${CONTAINER} site:flex site:flex-col site:items-center site:gap-6 site:text-center`}
      >
        {title || ctx.edit ? (
          <h2
            id={`${anchor}-titel`}
            data-field={titleField}
            className="site:max-w-[22ch] site:text-banner site:text-heading site:hyphens-manual site:break-words"
          >
            {editableText(ctx, titleField, copy.calloutDefault, title)}
          </h2>
        ) : (
          <h2 id={`${anchor}-titel`} className="site:sr-only">
            {copy.calloutDefault}
          </h2>
        )}
        {(text || ctx.edit) && (
          <p data-field={textField} className="site:max-w-[40ch] site:text-lead">
            {editableText(ctx, textField, copy.editCalloutText, text)}
          </p>
        )}
        {ctx.edit ? (
          <span data-field={labelField} className={BUTTON}>
            {ctx.edit.text(labelField, copy.editButtonLabel)}
          </span>
        ) : (
          label &&
          link && (
            <a
              href={link.href}
              {...(link.pageId !== null ? { 'data-site-page': link.pageId } : {})}
              data-field={labelField}
              className={BUTTON}
            >
              {label}
            </a>
          )
        )}
      </div>
    </Section>
  );
}
