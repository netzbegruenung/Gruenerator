/**
 * On touch, the tools for writing ride on top of the keyboard, as in a phone's own notes app:
 * „+“ for a block, bold, italic, link and Grünerieren. The page's viewport lets the keyboard lie
 * over the layout (`interactive-widget=resizes-visual`), so the bar follows the measured keyboard
 * (`--mobile-keyboard-offset`) instead of the bottom edge. It shows only while the text is being
 * written; moving, deleting and the block's details live in the Block sheet.
 */
import { useIsTouchDevice, useMobileKeyboardOffset } from '@gruenerator/shared/hooks';
import { Popover, PopoverContent, PopoverTrigger } from '@gruenerator/ui';
import { type Editor } from '@tiptap/react';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { FiPlus } from 'react-icons/fi';

import { addBlock, ARTICLE_BLOCKS } from './articleBlocks';
import { type AssistAction } from './assist';
import { BlockMenu } from './BlockMenu';
import { keepFocus, TextToolButtons, TextToolPanel, type TextPanel } from './TextTools';

export function KeyboardBar({
  editor,
  onAssist,
}: {
  editor: Editor;
  onAssist: ((action: AssistAction) => void) | null;
}) {
  const touch = useIsTouchDevice();
  const bar = useRef<HTMLDivElement>(null);
  useMobileKeyboardOffset(bar);
  const [panel, setPanel] = useState<TextPanel>(null);
  const [blocks, setBlocks] = useState(false);
  // Done writing (a sheet opened, the page was tapped): an open panel goes with the bar.
  const closePanel = useCallback(() => setPanel(null), []);
  const writing = useWriting(editor, bar, closePanel);

  // The block menu lies outside the bar; while it is open, a tap in it is still writing.
  if (!touch || (!writing && !blocks)) return null;
  return (
    <div
      ref={bar}
      className="article-keyboard-bar fixed inset-x-0 z-40 border-t border-grey-200 bg-background-pure dark:border-grey-700"
    >
      {panel && (
        <div className="border-b border-grey-200 dark:border-grey-700">
          <TextToolPanel editor={editor} onAssist={onAssist} panel={panel} onPanel={setPanel} />
        </div>
      )}
      <div
        role="toolbar"
        aria-label="Text bearbeiten"
        className="flex items-center gap-0.5 overflow-x-auto px-1.5 py-1"
      >
        <Popover open={blocks} onOpenChange={setBlocks}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="article-icon-button"
              aria-label="Block einfügen"
              onMouseDown={keepFocus}
            >
              <FiPlus aria-hidden />
            </button>
          </PopoverTrigger>
          <PopoverContent
            side="top"
            align="start"
            className="max-h-[50dvh] w-72 overflow-y-auto p-1.5"
            // The text keeps the focus, so the keyboard stays where it is.
            onOpenAutoFocus={(event) => event.preventDefault()}
          >
            <BlockMenu
              blocks={ARTICLE_BLOCKS}
              onPick={(block) => {
                setBlocks(false);
                addBlock(editor, block);
              }}
            />
          </PopoverContent>
        </Popover>
        <TextToolButtons editor={editor} onAssist={onAssist} panel={panel} onPanel={setPanel} />
      </div>
    </div>
  );
}

/** Whether the text is being written: the editor or the bar itself has the focus. */
function useWriting(
  editor: Editor,
  bar: RefObject<HTMLDivElement | null>,
  onStop: () => void
): boolean {
  const [writing, setWriting] = useState(() => editor.isFocused);
  useEffect(() => {
    const onFocus = () => setWriting(true);
    // A tap on the bar moves the focus there for a moment; only leaving both ends writing.
    const onBlur = () =>
      requestAnimationFrame(() => {
        if (editor.isFocused || bar.current?.contains(document.activeElement)) return;
        setWriting(false);
        onStop();
      });
    editor.on('focus', onFocus);
    editor.on('blur', onBlur);
    return () => {
      editor.off('focus', onFocus);
      editor.off('blur', onBlur);
    };
  }, [editor, bar, onStop]);
  return writing;
}
