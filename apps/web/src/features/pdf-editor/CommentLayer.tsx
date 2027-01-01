import { useParams } from 'react-router-dom';

import { usePdfCommentsStore } from './pdfCommentsStore';
import { usePdfUiStore } from './pdfUiStore';
import { CommentTool } from './tools/CommentTool';
import { useComments } from './useComments';

import type { PdfPageView } from './geometry';
import type { PageLayerContext, PdfPageInfo } from './pageLayers';

const PIN = 24;

const pinStyle = (x: number, y: number, scale: number, extra: object = {}) => ({
  position: 'absolute' as const,
  left: x * scale - PIN / 2,
  top: y * scale - PIN,
  width: PIN,
  height: PIN,
  borderRadius: `${PIN / 2}px ${PIN / 2}px ${PIN / 2}px 0`,
  ...extra,
});

/** Comment pins of one page (unrotated frame) plus the placing tool. */
export function CommentLayer({ page, ctx }: { page: PdfPageInfo; ctx: PageLayerContext }) {
  const { id: documentId = '' } = useParams<{ id: string }>();
  const tool = usePdfUiStore((s) => s.tool);
  const comments = useComments(documentId).data ?? [];
  const activeId = usePdfCommentsStore((s) => s.activeId);
  const pending = usePdfCommentsStore((s) => s.pending);
  const view: PdfPageView = {
    width: page.width,
    height: page.height,
    rotation: page.rotation,
    scale: page.scale,
  };
  const pageNumber = ctx.edits.pages.findIndex((p) => p.id === page.pageId) + 1;
  const roots = comments.filter((c) => c.parentId === null);
  const here = roots.filter((c) => c.pageId === page.pageId);

  return (
    <div
      data-testid={`pdfe-comments-${page.pageId}`}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    >
      {!ctx.readOnly && tool === 'comment' && (
        <CommentTool page={page} ctx={ctx} view={view} pageNumber={pageNumber} />
      )}
      {here.map((c) => {
        const n = roots.indexOf(c) + 1;
        return (
          <button
            key={c.id}
            type="button"
            className="pdfe-comment-pin"
            aria-label={`Kommentar ${n} auf Seite ${pageNumber}${c.authorName ? ` von ${c.authorName}` : ''}${c.resolved ? ' (erledigt)' : ''}`}
            aria-pressed={activeId === c.id}
            data-pdfe-keep-selection
            onClick={() => usePdfCommentsStore.getState().setActive(c.id)}
            style={pinStyle(c.x, c.y, page.scale, {
              pointerEvents: 'auto',
              border: '2px solid #fff',
              background: c.resolved ? '#6b7280' : '#46962b',
              color: '#fff',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              opacity: c.resolved ? 0.7 : 1,
              outline: activeId === c.id ? '2px solid #005437' : 'none',
            })}
          >
            {n}
          </button>
        );
      })}
      {pending && pending.pageId === page.pageId && (
        <div
          aria-hidden="true"
          style={pinStyle(pending.x, pending.y, page.scale, {
            border: '2px dashed #fff',
            background: '#005437',
          })}
        />
      )}
    </div>
  );
}
