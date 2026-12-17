import { type EditorProps } from '@tiptap/pm/view';

/**
 * Input rules of the hero claim, shared by the panel editor and the inline one on the page: Enter
 * does nothing (one line) unless the page shows the claim on two lines, where it starts line 2
 * (the schema allows no third), and a paste is taken as plain text with its lines joined,
 * whether it came as text or as HTML with one paragraph per line. The `paste` meta lets
 * CharacterCount cut a paste past the limit instead of refusing it.
 */
export function claimInputProps(
  twoLines = false
): Pick<EditorProps, 'handleKeyDown' | 'handlePaste'> {
  return { ...CLAIM_INPUT, handleKeyDown: (_view, event) => !twoLines && event.key === 'Enter' };
}

const CLAIM_INPUT: Pick<EditorProps, 'handlePaste'> = {
  handlePaste: (view, event) => {
    const text = event.clipboardData?.getData('text/plain');
    if (!text) return false;
    const line = text.replace(/\s+/g, ' ').trim();
    view.dispatch(view.state.tr.insertText(line).setMeta('paste', true).scrollIntoView());
    return true;
  },
};
