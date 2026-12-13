/** @jsxRuntime automatic @jsxImportSource react */
import {
  blockField,
  CONTAINER,
  editableText,
  type Placement,
  Section,
  type SectionContext,
} from '../layout.js';
import { Placeholder } from '../Placeholder.js';

/**
 * One sentence that sticks, between two blocks. Germany sets it in the display face behind a large
 * accent quotation mark, as gruene.de does; Austria sets it light on the dark green band.
 */
export function QuoteSection({ ctx, place }: { ctx: SectionContext; place: Placement<'quote'> }) {
  const { copy } = ctx;
  const { anchor, block } = place;
  const at = ctx.snapshot.locale === 'de-AT';
  const text = block.text.trim();
  const author = block.author.trim();
  const role = block.role.trim();
  const textField = blockField(block, 'text');
  const authorField = blockField(block, 'author');
  const roleField = blockField(block, 'role');

  return (
    <Section ctx={ctx} place={place} className="site:py-section">
      <h2 id={`${anchor}-titel`} className="site:sr-only">
        {copy.quoteHeading}
      </h2>
      <div className={CONTAINER}>
        {!text && !ctx.edit ? (
          <Placeholder field={textField} text={copy.emptyQuote} mode={ctx.mode} />
        ) : (
          <figure
            className={`site:mx-auto site:max-w-[46rem] ${at ? 'site:text-center' : 'site:flex site:gap-4 site:md:gap-6'}`}
          >
            {!at && (
              <span
                aria-hidden="true"
                className="site:font-display site:text-[clamp(4rem,3rem+4vw,7rem)] site:leading-[0.8] site:text-accent"
              >
                „
              </span>
            )}
            <div className="site:min-w-0">
              <blockquote
                data-field={textField}
                className={
                  at
                    ? 'site:text-lead site:font-[300] site:leading-[1.5]'
                    : 'site:font-display site:text-h2 site:leading-[1.15] site:text-heading site:hyphens-auto'
                }
              >
                <p>{editableText(ctx, textField, copy.emptyQuote, text)}</p>
              </blockquote>
              {(author || role || ctx.edit) && (
                <figcaption className="site:mt-5 site:text-body">
                  <span data-field={authorField} className="site:block site:font-[700]">
                    {editableText(ctx, authorField, copy.editQuoteAuthor, author)}
                  </span>
                  {(role || ctx.edit) && (
                    <span data-field={roleField} className="site:block">
                      {editableText(ctx, roleField, copy.editQuoteRole, role)}
                    </span>
                  )}
                </figcaption>
              )}
            </div>
          </figure>
        )}
      </div>
    </Section>
  );
}
