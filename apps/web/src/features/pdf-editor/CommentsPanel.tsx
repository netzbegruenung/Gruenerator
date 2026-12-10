import { type PdfComment } from '@gruenerator/contracts';
import { Button } from '@gruenerator/ui';
import { useState } from 'react';

import { usePdfCommentsStore } from './pdfCommentsStore';
import { useCommentActions, useComments } from './useComments';

import type { SidebarPanelProps } from './sidebarPanels';

const dateFmt = new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' });
const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : dateFmt.format(d);
};

function Entry({ comment }: { comment: PdfComment }) {
  return (
    <div className="flex flex-col gap-xs">
      <p className="text-xs text-grey-600 dark:text-grey-400">
        <strong>{comment.authorName ?? 'Unbekannt'}</strong> · {when(comment.createdAt)}
      </p>
      <p className="text-sm whitespace-pre-wrap">{comment.body}</p>
    </div>
  );
}

function Thread({
  root,
  replies,
  number,
  pageNumber,
  documentId,
  readOnly,
}: {
  root: PdfComment;
  replies: PdfComment[];
  number: number;
  pageNumber: number;
  documentId: string;
  readOnly: boolean;
}) {
  const { create, resolve } = useCommentActions(documentId);
  const active = usePdfCommentsStore((s) => s.activeId === root.id);
  const [reply, setReply] = useState('');
  const headingId = `pdfe-thread-${root.id}`;

  return (
    <li
      aria-labelledby={headingId}
      data-active={active}
      className="flex flex-col gap-sm py-sm border-b border-grey-200 dark:border-grey-700"
    >
      <h4 id={headingId} className="text-xs font-semibold">
        Kommentar {number} · Seite {pageNumber}
      </h4>
      <Entry comment={root} />
      {replies.map((r) => (
        <div key={r.id} className="pl-md border-l border-grey-200 dark:border-grey-700">
          <Entry comment={r} />
        </div>
      ))}
      {!readOnly && !root.resolved && (
        <form
          className="flex flex-col gap-xs"
          onSubmit={(e) => {
            e.preventDefault();
            const body = reply.trim();
            if (!body) return;
            create.mutate(
              { pageId: root.pageId, x: root.x, y: root.y, body, parentId: root.id },
              { onSuccess: () => setReply('') }
            );
          }}
        >
          <label className="sr-only" htmlFor={`${headingId}-reply`}>
            Antwort auf Kommentar {number}
          </label>
          <textarea
            id={`${headingId}-reply`}
            rows={2}
            maxLength={2000}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
          />
          <div className="flex gap-xs">
            <Button
              type="submit"
              variant="outline"
              size="sm"
              disabled={create.isPending || reply.trim() === ''}
            >
              Antworten
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={resolve.isPending}
              onClick={() => resolve.mutate({ commentId: root.id, resolved: true })}
            >
              Erledigt
            </Button>
          </div>
        </form>
      )}
      {!readOnly && root.resolved && (
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={resolve.isPending}
            onClick={() => resolve.mutate({ commentId: root.id, resolved: false })}
          >
            Wieder öffnen
          </Button>
        </div>
      )}
    </li>
  );
}

function Composer({ documentId, pageNumber }: { documentId: string; pageNumber: number }) {
  const pending = usePdfCommentsStore((s) => s.pending);
  const { create } = useCommentActions(documentId);
  const [body, setBody] = useState('');
  if (!pending) return null;
  return (
    <form
      className="flex flex-col gap-xs py-sm border-b border-grey-200 dark:border-grey-700"
      onSubmit={(e) => {
        e.preventDefault();
        const text = body.trim();
        if (!text) return;
        create.mutate(
          { pageId: pending.pageId, x: pending.x, y: pending.y, body: text, parentId: null },
          {
            onSuccess: (c) => {
              setBody('');
              usePdfCommentsStore.getState().cancelPin();
              usePdfCommentsStore.getState().setActive(c.id);
            },
          }
        );
      }}
    >
      <label htmlFor="pdfe-new-comment" className="text-xs font-semibold">
        Neuer Kommentar auf Seite {pageNumber}
      </label>
      <textarea
        id="pdfe-new-comment"
        rows={3}
        maxLength={2000}

        // eslint-disable-next-line jsx-a11y/no-autofocus -- comment field opened by the user
        autoFocus
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      <div className="flex gap-xs">
        <Button
          type="submit"
          variant="outline"
          size="sm"
          disabled={create.isPending || body.trim() === ''}
        >
          Kommentieren
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setBody('');
            usePdfCommentsStore.getState().cancelPin();
          }}
        >
          Abbrechen
        </Button>
      </div>
    </form>
  );
}

/** Comment threads of the document: open ones on top, resolved ones collapsed below. */
export function CommentsPanel({ documentId, edits, readOnly }: SidebarPanelProps) {
  const comments = useComments(documentId).data ?? [];
  const pending = usePdfCommentsStore((s) => s.pending);
  const pageNumberOf = (pageId: string) => edits.pages.findIndex((p) => p.id === pageId) + 1;
  const roots = comments.filter((c) => c.parentId === null);
  const repliesOf = (id: string) => comments.filter((c) => c.parentId === id);
  const thread = (root: PdfComment) => (
    <Thread
      key={root.id}
      root={root}
      replies={repliesOf(root.id)}
      number={roots.indexOf(root) + 1}
      pageNumber={pageNumberOf(root.pageId)}
      documentId={documentId}
      readOnly={readOnly}
    />
  );
  const open = roots.filter((c) => !c.resolved);
  const done = roots.filter((c) => c.resolved);

  return (
    <div data-pdfe-keep-selection className="px-md flex flex-col">
      {!readOnly && pending && (
        <Composer documentId={documentId} pageNumber={pageNumberOf(pending.pageId)} />
      )}
      {roots.length === 0 && !pending && (
        <p className="py-md text-sm text-grey-600 dark:text-grey-400">
          Neue Kommentare setzt du mit dem Werkzeug „Kommentar“ direkt auf die Seite.
        </p>
      )}
      {open.length > 0 && <ul className="flex flex-col">{open.map(thread)}</ul>}
      {done.length > 0 && (
        <details className="py-sm">
          <summary className="text-sm cursor-pointer">Erledigt · {done.length}</summary>
          <ul className="flex flex-col">{done.map(thread)}</ul>
        </details>
      )}
    </div>
  );
}
