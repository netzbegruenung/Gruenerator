/** The panels left of the text: the block library and the outline. */
import { cn } from '@gruenerator/shared/utils';
import { type Editor, useEditorState } from '@tiptap/react';
import { useId, useState } from 'react';

import {
  addBlock,
  ARTICLE_BLOCKS,
  ARTICLE_TEMPLATES,
  blockOf,
  insertAfterCurrent,
} from './articleBlocks';
import { currentBlock, goToBlock } from './blockCommands';
import { textStats } from './publishCheck';

export function BlockLibrary({ editor }: { editor: Editor }) {
  const [query, setQuery] = useState('');
  const searchId = useId();
  const needle = query.trim().toLowerCase();
  const groups = (['Text', 'Medien'] as const)
    .map((name) => ({
      name,
      blocks: ARTICLE_BLOCKS.filter(
        (block) => block.group === name && block.name.toLowerCase().includes(needle)
      ),
    }))
    .filter((group) => group.blocks.length);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-md pt-md pb-xs">
        <label htmlFor={searchId} className="mb-1.5 block text-sm font-bold">
          Block einfügen
        </label>
        <input
          id={searchId}
          type="search"
          className="article-field"
          placeholder="Suchen, z. B. Bild"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-sm pb-lg">
        {groups.map((group) => (
          <section key={group.name} aria-label={group.name} className="pt-sm">
            <h2 className="m-0 px-1.5 pb-1 text-xs font-normal text-grey-600 dark:text-grey-400">
              {group.name}
            </h2>
            <div className="grid grid-cols-3 gap-1">
              {group.blocks.map((block) => {
                const Icon = block.icon;
                return (
                  <button
                    key={block.id}
                    type="button"
                    className="article-tile"
                    onClick={() => addBlock(editor, block)}
                  >
                    <Icon aria-hidden className="size-6" />
                    <span>{block.name}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
        {!groups.length && <p className="m-sm text-sm">Kein Block passt zu deiner Suche.</p>}
        {!needle && (
          <section aria-label="Vorlagen" className="pt-md">
            <h2 className="m-0 px-1.5 pb-1 text-xs font-normal text-grey-600 dark:text-grey-400">
              Vorlagen aus mehreren Blöcken
            </h2>
            {ARTICLE_TEMPLATES.map((template) => {
              const Icon = template.icon;
              return (
                <button
                  key={template.name}
                  type="button"
                  className="article-menu-item"
                  onClick={() => insertAfterCurrent(editor, template.content)}
                >
                  <Icon aria-hidden className="size-5" />
                  {template.name}
                </button>
              );
            })}
          </section>
        )}
      </div>
    </div>
  );
}

const MAX_OUTLINE_TEXT = 60;

export function ArticleOutline({ editor }: { editor: Editor }) {
  const outline = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const items: { name: string; text: string; heading: number }[] = [];
      e.state.doc.forEach((node) => {
        const block = blockOf(node);
        const text = node.textContent.trim();
        items.push({
          name: block.name,
          text: text ? text.slice(0, MAX_OUTLINE_TEXT) : block.name,
          heading: node.type.name === 'heading' ? Number(node.attrs['level']) : 0,
        });
      });
      return {
        items,
        current: currentBlock(e)?.index ?? -1,
        stats: textStats(e.state.doc.textBetween(0, e.state.doc.content.size, ' ', ' ')),
      };
    },
  });
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <nav aria-label="Gliederung" className="min-h-0 flex-1 overflow-auto px-sm py-md">
        <h2 className="m-0 px-2.5 pb-1 text-sm font-bold">Gliederung</h2>
        <ol className="m-0 list-none p-0">
          {outline.items.map((item, index) => (
            // Positions are the identity here: the outline mirrors the text's order.
            // eslint-disable-next-line react/no-array-index-key
            <li key={index}>
              <button
                type="button"
                aria-current={index === outline.current ? 'true' : undefined}
                aria-label={`${item.name}: ${item.text}`}
                onClick={() => goToBlock(editor, index)}
                className={cn(
                  'article-menu-item min-h-10 text-sm',
                  item.heading === 3 && 'pl-6',
                  item.heading === 2 && 'font-bold',
                  index === outline.current && 'is-active'
                )}
              >
                <span className="truncate">{item.text}</span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <p className="m-0 border-t border-grey-200 px-md py-sm text-sm text-grey-600 dark:border-grey-700 dark:text-grey-400">
        {`${outline.stats.words} Wörter, ${outline.stats.minutes} Min. Lesezeit`}
      </p>
    </div>
  );
}
