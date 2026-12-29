/**
 * What the toolbar and the slash menu add for the article blocks: the info box,
 * alt text, credit and width of an image and the source of a quote.
 */
import { insertOrUpdateBlockForSlashMenu } from '@blocknote/core/extensions';
import {
  type DefaultReactSuggestionItem,
  FileRenameButton,
  ScreenReaderOnlySubmit,
  useBlockNoteEditor,
  useComponentsContext,
  useEditorState,
  usePortalElement,
} from '@blocknote/react';
import { useState } from 'react';
import { RiInformationLine } from 'react-icons/ri';

import { type docsEditorSchema } from './schema';

type DocsEditor = typeof docsEditorSchema.BlockNoteEditor;

/** The one selected block, for those who may edit. */
function useSelectedBlock() {
  // The toolbar context is untyped; this is the docs editor.
  const editor = useBlockNoteEditor() as unknown as DocsEditor;
  const block = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      if (!current.isEditable) return null;
      const blocks = current.getSelection()?.blocks ?? [current.getTextCursorPosition().block];
      return blocks.length === 1 ? blocks[0]! : null;
    },
  });
  return { editor, block };
}

function TextDetail({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const Components = useComponentsContext()!;
  const portalElement = usePortalElement();
  const editor = useBlockNoteEditor();
  const [open, setOpenState] = useState(false);

  // As BlockNote's own fields: back to the text, so the mobile keyboard stays.
  const setOpen = (next: boolean) => {
    if (!next) editor.focus();
    setOpenState(next);
  };

  return (
    <Components.Generic.Popover.Root
      open={open}
      onOpenChange={setOpen}
      portalElement={portalElement}
    >
      <Components.Generic.Popover.Trigger>
        <Components.FormattingToolbar.Button
          className="bn-toolbar-button"
          label={label}
          mainTooltip={label}
          onClick={() => setOpen(!open)}
        >
          {label}
        </Components.FormattingToolbar.Button>
      </Components.Generic.Popover.Trigger>
      <Components.Generic.Popover.Content
        className="bn-popover-content bn-form-popover"
        variant="form-popover"
      >
        {/* BlockNote's popover is a dialog without a name and takes no prop for one. */}
        <div ref={(node) => node?.closest('[role="dialog"]')?.setAttribute('aria-label', label)} />
        <Components.Generic.Form.Root
          onSubmit={() => setOpen(false)}
          submitButton={<ScreenReaderOnlySubmit />}
        >
          <Components.Generic.Form.TextInput
            name={label}
            label={label}
            icon={null}
            value={value}
            autoFocus
            autoComplete="off"
            placeholder={label}
            onChange={(event) => onChange(event.currentTarget.value)}
          />
        </Components.Generic.Form.Root>
      </Components.Generic.Popover.Content>
    </Components.Generic.Popover.Root>
  );
}

export function ArticleDetailButtons() {
  const Components = useComponentsContext()!;
  const { editor, block } = useSelectedBlock();

  if (block?.type === 'quote') {
    return (
      <TextDetail
        key={block.id}
        label="Quelle"
        value={block.props.cite}
        onChange={(cite) => editor.updateBlock(block.id, { props: { cite } })}
      />
    );
  }
  if (block?.type !== 'image' || !block.props.url) return null;
  const { name, credit, wide } = block.props;
  return (
    <>
      <TextDetail
        key={`${block.id}-alt`}
        label="Alt-Text"
        value={name}
        onChange={(value) => editor.updateBlock(block.id, { props: { name: value } })}
      />
      <TextDetail
        key={`${block.id}-credit`}
        label="Nachweis"
        value={credit}
        onChange={(value) => editor.updateBlock(block.id, { props: { credit: value } })}
      />
      <Components.FormattingToolbar.Button
        className="bn-toolbar-button"
        label="Breit"
        mainTooltip="Bild breit darstellen"
        isSelected={wide}
        onClick={() => editor.updateBlock(block.id, { props: { wide: !wide } })}
      >
        Breit
      </Components.FormattingToolbar.Button>
    </>
  );
}

/** BlockNote's „rename“ edits an image's alt text, which „Alt-Text“ does. */
export function NonImageRenameButton() {
  const { block } = useSelectedBlock();
  return block?.type === 'image' ? null : <FileRenameButton />;
}

/** „Infobox“ right after the quote, in the same group of the menu. */
export function withInfoBoxItem(
  editor: DocsEditor,
  items: DefaultReactSuggestionItem[]
): DefaultReactSuggestionItem[] {
  const { title, group } = editor.dictionary.slash_menu.quote;
  const after = items.findIndex((item) => item.title === title) + 1;
  const at = after || items.length;
  const infoBox: DefaultReactSuggestionItem = {
    title: 'Infobox',
    subtext: 'Hervorgehobener Kasten',
    aliases: ['infobox', 'info', 'kasten', 'hinweis'],
    group,
    icon: <RiInformationLine size={18} />,
    onItemClick: () => insertOrUpdateBlockForSlashMenu(editor, { type: 'infoBox' }),
  };
  return [...items.slice(0, at), infoBox, ...items.slice(at)];
}
