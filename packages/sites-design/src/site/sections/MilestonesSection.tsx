/** @jsxRuntime automatic @jsxImportSource react */
import {
  blockField,
  CONTAINER,
  editableText,
  innerId,
  itemField,
  type Placement,
  Section,
  type SectionContext,
  SectionHeading,
} from '../layout.js';
import { hasCardText } from '../../model/visibility.js';
import { Placeholder } from '../Placeholder.js';

/**
 * What someone has achieved, as a numbered list. Germany sets large display digits beside each
 * entry in two columns; Austria keeps one column and puts the number before the bold title.
 */
export function MilestonesSection({
  ctx,
  place,
}: {
  ctx: SectionContext;
  place: Placement<'milestones'>;
}) {
  const { copy } = ctx;
  const { anchor, block } = place;
  const at = ctx.snapshot.locale === 'de-AT';
  const titleField = blockField(block, 'title');
  const title = block.title.trim() || copy.milestonesDefault;
  const listField = `blocks.${block.id}`;
  const items = ctx.edit ? block.items : block.items.filter(hasCardText);

  return (
    <Section ctx={ctx} place={place} className="site:py-section">
      <div className={`${CONTAINER} site:flex site:flex-col site:gap-8`}>
        <div>
          <SectionHeading id={`${anchor}-titel`} field={titleField} bar={block.headingBar}>
            {editableText(ctx, titleField, copy.milestonesDefault, title)}
          </SectionHeading>
        </div>
        {block.items.length === 0 ? (
          <Placeholder field={listField} text={copy.emptyMilestones} mode={ctx.mode} />
        ) : (
          <ol
            data-field={listField}
            className={
              at
                ? 'site:flex site:max-w-prose site:flex-col site:gap-6'
                : 'site:grid site:gap-x-12 site:gap-y-8 site:md:grid-cols-2'
            }
          >
            {items.map((item, i) => {
              const headingId = innerId(place, `erfolg-${i + 1}-titel`);
              const itemTitleField = itemField(block, item.id, 'title');
              const itemTextField = itemField(block, item.id, 'text');
              const itemTitle = item.title.trim();
              const showTitle = ctx.edit !== null || itemTitle !== '';
              return (
                <li
                  key={item.id}
                  data-item-id={item.id}
                  aria-labelledby={showTitle ? headingId : undefined}
                  className={at ? '' : 'site:flex site:items-start site:gap-5'}
                >
                  {!at && (
                    <span
                      aria-hidden="true"
                      className="site:min-w-[2ch] site:font-display site:text-tile site:leading-none site:text-accent"
                    >
                      {i + 1}
                    </span>
                  )}
                  <div className="site:min-w-0">
                    {showTitle && (
                      <h3
                        id={headingId}
                        data-field={itemTitleField}
                        className="site:mb-2 site:text-h3 site:leading-[1.2] site:text-heading site:hyphens-manual site:break-words"
                      >
                        {at && <span aria-hidden="true">{`${i + 1}. `}</span>}
                        {editableText(ctx, itemTitleField, copy.editCardTitle, itemTitle)}
                      </h3>
                    )}
                    {(item.text.trim() || ctx.edit) && (
                      <p data-field={itemTextField}>
                        {editableText(ctx, itemTextField, copy.editCardText, item.text.trim())}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </Section>
  );
}
