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
 * Three to five statements with one sentence each, on one card: the key points box under the
 * head of a gruene.de topic page. Germany lifts the card with a shadow; Austria lays it flat.
 */
export function HighlightsSection({
  ctx,
  place,
}: {
  ctx: SectionContext;
  place: Placement<'highlights'>;
}) {
  const { copy } = ctx;
  const { anchor, ground, block } = place;
  const at = ctx.snapshot.locale === 'de-AT';
  const cardGround = ground === 'paper' ? 'surface' : 'paper';
  const titleField = blockField(block, 'title');
  const title = block.title.trim() || copy.highlightsDefault;
  const listField = `blocks.${block.id}`;
  const items = ctx.edit ? block.items : block.items.filter(hasCardText);

  return (
    <Section ctx={ctx} place={place} className="site:py-section">
      <div className={`${CONTAINER} site:flex site:flex-col site:gap-8`}>
        <div>
          <SectionHeading id={`${anchor}-titel`} field={titleField} bar={block.headingBar}>
            {editableText(ctx, titleField, copy.highlightsDefault, title)}
          </SectionHeading>
        </div>
        {items.length === 0 ? (
          <Placeholder field={listField} text={copy.emptyHighlights} mode={ctx.mode} />
        ) : (
          <ul
            data-field={listField}
            data-ground={cardGround}
            className={`site:grid site:gap-8 site:rounded-card site:p-6 site:md:grid-cols-2 ${block.columns === 2 ? '' : 'site:lg:grid-cols-3'} site:lg:p-10 ${at ? '' : 'site:shadow-lg'}`}
          >
            {items.map((item, i) => {
              const headingId = innerId(place, `kernpunkt-${i + 1}-titel`);
              const itemTitle = item.title.trim();
              const showTitle = ctx.edit !== null || itemTitle !== '';
              return (
                <li
                  key={item.id}
                  data-item-id={item.id}
                  aria-labelledby={showTitle ? headingId : undefined}
                >
                  {showTitle && (
                    <h3
                      id={headingId}
                      data-field={itemField(block, item.id, 'title')}
                      className="site:mb-2 site:text-h3 site:leading-[1.2] site:text-heading site:hyphens-manual site:break-words"
                    >
                      {editableText(
                        ctx,
                        itemField(block, item.id, 'title'),
                        copy.editCardTitle,
                        itemTitle
                      )}
                    </h3>
                  )}
                  {(item.text.trim() || ctx.edit) && (
                    <p data-field={itemField(block, item.id, 'text')}>
                      {editableText(
                        ctx,
                        itemField(block, item.id, 'text'),
                        copy.editCardText,
                        item.text.trim()
                      )}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Section>
  );
}
