import { type EditorProps } from '@tiptap/pm/view';

/**
 * Input rules of the hero claim, shared by the panel editor and the inline one on the page: Enter
 * does nothing (one line), and a paste is taken as plain text with its lines joined, whether it
 * came as text or as HTML with one paragraph per line (the one-paragraph schema would keep only
 * the first). The `paste` meta lets CharacterCount cut a paste past the limit instead of refusing
 * it.
 */
export const claimInputProps: Pick<EditorProps, 'handleKeyDown' | 'handlePaste'> = {
  handleKeyDown: (_view, event) => event.key === 'Enter',
  handlePaste: (view, event) => {
    const text = event.clipboardData?.getData('text/plain');
    if (!text) return false;
    const line = text.replace(/\s+/g, ' ').trim();
    view.dispatch(view.state.tr.insertText(line).setMeta('paste', true).scrollIntoView());
    return true;
  },
};
