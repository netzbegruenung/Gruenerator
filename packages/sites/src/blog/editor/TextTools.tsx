/**
 * The tools for running text, shared by the two bars that carry them: the bar over marked text
 * (mouse) and the bar over the keyboard (touch). Each bar owns which panel is open; the buttons and
 * panels here only act on the editor.
 */
import { isSafeLinkHref } from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import { useEditorState, type Editor } from '@tiptap/react';
import { useState, type MouseEvent } from 'react';
import { FiBold, FiItalic, FiLink } from 'react-icons/fi';

import { ASSIST_ACTIONS, type AssistAction } from './assist';

export type TextPanel = 'link' | 'assist' | null;

type OnAssist = ((action: AssistAction) => void) | null | undefined;

/** A tap on a tool must not take the focus from the text, or the phone's keyboard would close. */
export const keepFocus = (event: MouseEvent) => event.preventDefault();

/** Bold, italic, link and — with a chat — Grünerieren. */
export function TextToolButtons({
  editor,
  onAssist,
  panel,
  onPanel,
}: {
  editor: Editor;
  onAssist: OnAssist;
  panel: TextPanel;
  onPanel: (panel: TextPanel) => void;
}) {
  const marks = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      link: e.isActive('link'),
    }),
  });
  return (
    <>
      <button
        type="button"
        className={cn('article-icon-button', marks.bold && 'is-on')}
        aria-label="Fett"
        aria-pressed={marks.bold}
        onMouseDown={keepFocus}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <FiBold aria-hidden />
      </button>
      <button
        type="button"
        className={cn('article-icon-button', marks.italic && 'is-on')}
        aria-label="Kursiv"
        aria-pressed={marks.italic}
        onMouseDown={keepFocus}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <FiItalic aria-hidden />
      </button>
      <button
        type="button"
        className={cn('article-icon-button', (marks.link || panel === 'link') && 'is-on')}
        aria-label="Link"
        aria-expanded={panel === 'link'}
        onMouseDown={keepFocus}
        onClick={() => onPanel(panel === 'link' ? null : 'link')}
      >
        <FiLink aria-hidden />
      </button>
      {onAssist && (
        <>
          <span aria-hidden className="mx-0.5 h-6 w-px shrink-0 bg-grey-200 dark:bg-grey-700" />
          <button
            type="button"
            className={cn('article-text-button is-brand', panel === 'assist' && 'is-on')}
            aria-expanded={panel === 'assist'}
            onMouseDown={keepFocus}
            onClick={() => onPanel(panel === 'assist' ? null : 'assist')}
          >
            Grünerieren
          </button>
        </>
      )}
    </>
  );
}

/** The open panel of a bar: the link address or the Grünerieren choices. */
export function TextToolPanel({
  editor,
  onAssist,
  panel,
  onPanel,
}: {
  editor: Editor;
  onAssist: OnAssist;
  panel: TextPanel;
  onPanel: (panel: TextPanel) => void;
}) {
  if (panel === 'link') return <LinkField editor={editor} onDone={() => onPanel(null)} />;
  if (panel !== 'assist' || !onAssist) return null;
  return (
    <div className="flex flex-col p-1">
      {ASSIST_ACTIONS.map((action) => (
        <button
          key={action.id}
          type="button"
          className="article-menu-item"
          onMouseDown={keepFocus}
          onClick={() => {
            onPanel(null);
            onAssist(action.id);
          }}
        >
          {action.label}
        </button>
      ))}
    </div>
  );
}

function LinkField({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const current: unknown = editor.getAttributes('link')['href'];
  const [href, setHref] = useState(typeof current === 'string' ? current : '');
  const [error, setError] = useState('');
  const apply = () => {
    const value = href.trim();
    if (!value) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      onDone();
      return;
    }
    const target = /^(https?:|mailto:|tel:)/.test(value) ? value : `https://${value}`;
    if (!isSafeLinkHref(target)) {
      setError('Nur Adressen mit https://, mailto: oder tel:');
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: target }).run();
    onDone();
  };
  return (
    <div className="flex flex-col gap-1 p-1.5">
      <div className="flex gap-xs">
        <input
          // eslint-disable-next-line jsx-a11y/no-autofocus -- opened to type the address now
          autoFocus
          type="url"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          enterKeyHint="done"
          aria-label="Link-Adresse"
          placeholder="Adresse einfügen"
          value={href}
          onChange={(event) => setHref(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              apply();
            }
            if (event.key === 'Escape') onDone();
          }}
          className="article-field min-w-0 flex-1 sm:min-w-56"
        />
        <button type="button" className="article-pill is-filled" onClick={apply}>
          Setzen
        </button>
      </div>
      {error && <p className="m-0 text-xs text-red-700">{error}</p>}
    </div>
  );
}
