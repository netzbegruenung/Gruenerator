import { cn } from '@gruenerator/shared/utils';
import { type Editor } from '@tiptap/core';
import { Extension } from '@tiptap/core';
import { useEffect, useId, useRef, useState } from 'react';

import { ARTICLE_BLOCKS, type ArticleBlock } from './articleBlocks';

/** Blocks whose name contains the query; all of them for an empty one. */
export function blocksMatching(query: string): readonly ArticleBlock[] {
  const needle = query.trim().toLowerCase();
  return needle
    ? ARTICLE_BLOCKS.filter((block) => block.name.toLowerCase().includes(needle))
    : ARTICLE_BLOCKS;
}

/** The list of blocks to add: shared by the slash menu and the „+“ at an empty line. */
export function BlockMenu({
  blocks,
  active,
  onPick,
  label = 'Blöcke',
}: {
  blocks: readonly ArticleBlock[];
  /** The option the arrow keys point at (slash menu); none for the mouse-driven „+“. */
  active?: number;
  onPick: (block: ArticleBlock) => void;
  label?: string;
}) {
  const id = useId();
  if (!blocks.length) {
    return <p className="m-0 p-sm text-sm">Kein passender Block</p>;
  }
  return (
    <div
      role="listbox"
      aria-label={label}
      // The cursor stays in the text; the arrow keys move the active option from there.
      tabIndex={-1}
      aria-activedescendant={active === undefined ? undefined : `${id}-${active}`}
      className="flex flex-col"
    >
      {blocks.map((block, index) => {
        const Icon = block.icon;
        return (
          <button
            key={block.id}
            id={`${id}-${index}`}
            type="button"
            role="option"
            aria-selected={index === active}
            // Keeps the cursor in the text: the pick replaces the line it is on.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onPick(block)}
            className={cn('article-menu-item', index === active && 'is-active')}
          >
            <Icon aria-hidden className="size-5 shrink-0" />
            <span className="flex flex-col leading-tight">
              <span>{block.name}</span>
              <span className="text-xs text-grey-600 dark:text-grey-400">{block.hint}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ── Slash menu: `/` at the start of an empty line ───────────────────────────

export interface SlashQuery {
  query: string;
  /** Range of the `/…` text, removed when a block is picked. */
  from: number;
  to: number;
}

/** The `/…` the cursor stands behind, on a line of its own; null when there is none. */
export function slashQueryOf(editor: Editor): SlashQuery | null {
  const { selection } = editor.state;
  if (!selection.empty) return null;
  const { $from } = selection;
  if ($from.depth !== 1 || $from.parent.type.name !== 'paragraph') return null;
  const text = $from.parent.textContent;
  if (!text.startsWith('/') || text.length > 20 || $from.parentOffset !== text.length) return null;
  return { query: text.slice(1), from: $from.start(), to: $from.end() };
}

type SlashKey = 'ArrowUp' | 'ArrowDown' | 'Enter' | 'Escape';

/** The open slash menu of an editor, which gets the menu keys first. */
const slashHandlers = new WeakMap<Editor, (key: SlashKey) => boolean>();

/** Hands the menu keys to the open slash menu before the editor acts on them. */
export const SlashMenuKeys = Extension.create({
  name: 'slashMenuKeys',
  priority: 1000,
  addKeyboardShortcuts() {
    const run = (key: SlashKey) => () => slashHandlers.get(this.editor)?.(key) ?? false;
    return {
      ArrowUp: run('ArrowUp'),
      ArrowDown: run('ArrowDown'),
      Enter: run('Enter'),
      Escape: run('Escape'),
    };
  },
});

/** State and keys of the slash menu; `null` while there is no `/…` to complete. */
export function useSlashMenu(editor: Editor, slash: SlashQuery | null) {
  // The arrow position belongs to one query; typing on starts again at the top.
  const [cursor, setCursor] = useState({ query: '', index: 0 });
  // Escape closes the menu for this `/…`; typing on reopens it.
  const [dismissed, setDismissed] = useState<string | null>(null);
  const key = slash ? `${slash.from}:${slash.query}` : null;
  const open = slash !== null && dismissed !== key;
  const blocks = slash ? blocksMatching(slash.query) : [];
  const active = slash && cursor.query === slash.query ? cursor.index : 0;
  const step = (by: number) =>
    setCursor({ query: slash?.query ?? '', index: (active + by + blocks.length) % blocks.length });

  const pick = (block: ArticleBlock) => {
    if (!slash) return;
    editor.chain().focus().deleteRange({ from: slash.from, to: slash.to }).run();
    block.insert(editor);
  };

  const handle = (pressed: SlashKey): boolean => {
    if (!open) return false;
    if (pressed === 'Escape') {
      setDismissed(key);
      return true;
    }
    if (!blocks.length) return false;
    if (pressed === 'ArrowDown') step(1);
    else if (pressed === 'ArrowUp') step(-1);
    else pick(blocks[Math.min(active, blocks.length - 1)]!);
    return true;
  };
  // The editor's keys call the newest handler; it is registered once per editor.
  const latest = useRef(handle);
  useEffect(() => {
    latest.current = handle;
  });
  useEffect(() => {
    slashHandlers.set(editor, (pressed) => latest.current(pressed));
    return () => {
      slashHandlers.delete(editor);
    };
  }, [editor]);

  return { open, blocks, active, pick };
}
