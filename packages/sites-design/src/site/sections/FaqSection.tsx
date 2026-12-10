/** @jsxRuntime automatic @jsxImportSource react */
import { isRichTextDocEmpty } from '@gruenerator/contracts';

import {
  blockField,
  CONTAINER,
  editableText,
  itemField,
  type Placement,
  PROSE,
  Section,
  type SectionContext,
  SectionHeading,
} from '../layout.js';
import { hasQuestion } from '../../model/visibility.js';
import { Placeholder } from '../Placeholder.js';
import { SiteRichText } from '../SiteRichText.js';

const QUESTION =
  'site:flex site:w-full site:items-center site:justify-between site:gap-4 site:py-4 site:text-h3 site:font-[700] site:leading-[1.2] site:text-heading site:hyphens-manual site:break-words';

function Chevron({ at }: { at: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`site:shrink-0 site:transition-transform site:group-open:rotate-180 ${at ? 'site:text-accent' : ''}`}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/**
 * Questions that fold open, as on the FAQ pages of gruene.de and gruene.at: plain `<details>`
 * without script. Germany separates the rows with lines, Austria frames each row. While editing,
 * every answer stays open on plain elements — inside a `<summary>` the space bar would fold the
 * row while someone types the question.
 */
export function FaqSection({ ctx, place }: { ctx: SectionContext; place: Placement<'faq'> }) {
  const { copy } = ctx;
  const { anchor, block } = place;
  const at = ctx.snapshot.locale === 'de-AT';
  const titleField = blockField(block, 'title');
  const title = block.title.trim() || copy.faqDefault;
  const listField = `blocks.${block.id}`;
  const items = ctx.edit ? block.items : block.items.filter(hasQuestion);
  const row = at
    ? 'site:rounded-card site:border-2 site:border-ink/15 site:px-5'
    : 'site:border-b-2 site:border-ink/15';

  return (
    <Section ctx={ctx} place={place} className="site:py-section">
      <div className={`${CONTAINER} site:flex site:flex-col site:gap-8`}>
        <div>
          <SectionHeading id={`${anchor}-titel`} field={titleField} bar={block.headingBar}>
            {editableText(ctx, titleField, copy.faqDefault, title)}
          </SectionHeading>
        </div>
        {block.items.length === 0 ? (
          <Placeholder field={listField} text={copy.emptyFaq} mode={ctx.mode} />
        ) : (
          <ul
            data-field={listField}
            className={`${PROSE} site:flex site:flex-col ${at ? 'site:gap-3' : 'site:border-t-2 site:border-ink/15'}`}
          >
            {items.map((item) => {
              const question = item.title.trim();
              const questionField = itemField(block, item.id, 'title');
              const answerField = itemField(block, item.id, 'content');
              if (ctx.edit) {
                return (
                  <li key={item.id} data-item-id={item.id} className={row}>
                    <div data-field={questionField} className={QUESTION}>
                      {ctx.edit.text(questionField, copy.editQuestion)}
                    </div>
                    <div data-rich-text="" data-field={answerField} className="site:pb-4">
                      {ctx.edit.richText(answerField, copy.editAnswer)}
                    </div>
                  </li>
                );
              }
              return (
                <li key={item.id} data-item-id={item.id} className={row}>
                  <details className="site:group">
                    <summary
                      data-field={questionField}
                      className={`${QUESTION} site:cursor-pointer site:list-none site:[&::-webkit-details-marker]:hidden`}
                    >
                      <span>{question}</span>
                      <Chevron at={at} />
                    </summary>
                    {!isRichTextDocEmpty(item.content) && (
                      <div className="site:pb-4">
                        <SiteRichText
                          content={item.content}
                          headingOffset={2}
                          field={answerField}
                        />
                      </div>
                    )}
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Section>
  );
}
