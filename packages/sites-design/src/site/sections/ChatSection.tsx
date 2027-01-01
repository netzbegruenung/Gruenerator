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
 * The block „Chat“: a heading, a sentence and a button that opens the Website's Chatbot. The
 * button is a link to `<Website>/chat`; with the launcher on the page, the chat script opens the
 * panel instead (`data-chat-trigger`). The public page leaves the block out while the Chatbot
 * does not answer (`renderSitePage`), so `chatHref` is only null in the editor and the preview.
 */
export function ChatSection({ ctx, place }: { ctx: SectionContext; place: Placement<'chat'> }) {
  const { copy } = ctx;
  const { anchor, block } = place;
  const title = block.title.trim();
  const text = block.text.trim();
  const label = block.buttonLabel.trim() || copy.chatDefault;
  const titleField = blockField(block, 'title');
  const textField = blockField(block, 'text');
  const labelField = blockField(block, 'buttonLabel');

  return (
    <Section ctx={ctx} place={place} className="site:py-section">
      <div
        className={`${CONTAINER} site:flex site:flex-col site:items-center site:gap-6 site:text-center`}
      >
        <h2
          id={`${anchor}-titel`}
          data-field={titleField}
          className="site:max-w-[22ch] site:text-banner site:text-heading site:hyphens-manual site:break-words"
        >
          {editableText(ctx, titleField, copy.chatDefault, title || copy.chatDefault)}
        </h2>
        {(text || ctx.edit) && (
          <p data-field={textField} className="site:max-w-[40ch] site:text-lead">
            {editableText(ctx, textField, copy.editCalloutText, text)}
          </p>
        )}
        {ctx.edit || !ctx.chatHref ? (
          <span data-field={labelField} className={BUTTON}>
            {ctx.edit ? ctx.edit.text(labelField, copy.editButtonLabel) : label}
          </span>
        ) : (
          <a href={ctx.chatHref} data-chat-trigger data-field={labelField} className={BUTTON}>
            {label}
          </a>
        )}
      </div>
    </Section>
  );
}
