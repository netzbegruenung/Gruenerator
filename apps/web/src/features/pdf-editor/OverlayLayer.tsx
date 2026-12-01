import { type PdfBox, type PdfItem } from '@gruenerator/contracts';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useParams } from 'react-router-dom';

import { platformFetch } from '../../utils/platformFetch';

import { screenDeltaToPage, type PdfPageView } from './geometry';
import { itemBounds, ITEM_KIND_LABEL } from './itemBounds';
import { removeItem, translateItem, updateItem, type PdfItemPatch } from './mutations/items';
import { pdfApiPath } from './pdfApiPath';
import { usePdfItemUiStore } from './pdfItemUiStore';
import { usePdfRemoteStore } from './pdfRemoteStore';
import { usePdfUiStore } from './pdfUiStore';
import { HighlightTool } from './tools/HighlightTool';
import { ImageTool } from './tools/ImageTool';
import { InkTool } from './tools/InkTool';
import { RedactTool } from './tools/RedactSurface';
import { ShapeTool } from './tools/ShapeTool';
import { TextTool } from './tools/TextTool';

import type { PageLayerContext, PdfPageInfo } from './pageLayers';

import './pdfItems.css';

type Corner = 'nw' | 'ne' | 'sw' | 'se';
const CORNERS: Corner[] = ['nw', 'ne', 'sw', 'se'];
const MIN_SIZE = 6;
const DRAG_THRESHOLD = 3;

const imageUrls = new Map<string, Promise<string | null>>();

/** Fetches a stored image with the app's authenticated fetch and shows it as a blob URL. */
function useImageUrl(
  documentId: string | undefined,
  imageId: string,
  guest: boolean
): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!documentId || typeof URL.createObjectURL !== 'function') return;
    const key = `${guest ? 'public/' : ''}${documentId}/${imageId}`;
    let promise = imageUrls.get(key);
    if (!promise) {
      promise = platformFetch(`${pdfApiPath(documentId, guest)}/images/${imageId}`, {
        credentials: 'include',
      })
        .then(async (res) => (res.ok ? URL.createObjectURL(await res.blob()) : null))
        .catch(() => null);
      imageUrls.set(key, promise);
    }
    let live = true;
    void promise.then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [documentId, imageId, guest]);
  return url;
}

function ItemImage({
  item,
  documentId,
  guest,
}: {
  item: Extract<PdfItem, { type: 'image' }>;
  documentId?: string;
  guest: boolean;
}) {
  const url = useImageUrl(documentId, item.imageId, guest);
  if (!url) return null;
  return (
    <img
      src={url}
      alt=""
      draggable={false}
      style={{ width: '100%', height: '100%', display: 'block', objectFit: 'fill' }}
    />
  );
}

function ShapeSvg({ item, scale }: { item: Extract<PdfItem, { type: 'shape' }>; scale: number }) {
  const w = item.box.w * scale;
  const h = item.box.h * scale;
  const sw = item.width * scale;
  const common = {
    stroke: item.stroke,
    strokeWidth: sw,
    fill: item.fill ?? 'none',
  };
  let body;
  if (item.shape === 'rect') {
    body = (
      <rect
        x={sw / 2}
        y={sw / 2}
        width={Math.max(0, w - sw)}
        height={Math.max(0, h - sw)}
        {...common}
      />
    );
  } else if (item.shape === 'ellipse') {
    body = (
      <ellipse
        cx={w / 2}
        cy={h / 2}
        rx={Math.max(0, w / 2 - sw / 2)}
        ry={Math.max(0, h / 2 - sw / 2)}
        {...common}
      />
    );
  } else {
    const angle = Math.atan2(h, w);
    const head = Math.max(8, sw * 4);
    const a1 = angle + Math.PI - 0.45;
    const a2 = angle + Math.PI + 0.45;
    body = (
      <>
        <line x1={0} y1={0} x2={w} y2={h} {...common} fill="none" strokeLinecap="round" />
        {item.shape === 'arrow' && (
          <polyline
            points={`${w + head * Math.cos(a1)},${h + head * Math.sin(a1)} ${w},${h} ${w + head * Math.cos(a2)},${h + head * Math.sin(a2)}`}
            {...common}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </>
    );
  }
  return (
    <svg width={w} height={h} style={{ display: 'block', overflow: 'visible' }} aria-hidden="true">
      {body}
    </svg>
  );
}

function ItemBody({
  item,
  bounds,
  scale,
  documentId,
  guest,
}: {
  item: PdfItem;
  bounds: PdfBox;
  scale: number;
  documentId?: string;
  guest: boolean;
}) {
  switch (item.type) {
    case 'text':
      return (
        <div
          className="pdfe-item-text"
          style={{
            fontSize: item.fontSize * scale,
            fontWeight: item.bold ? 700 : 400,
            fontStyle: item.italic ? 'italic' : 'normal',
            textDecoration: item.underline ? 'underline' : 'none',
            color: item.color,
          }}
        >
          {item.text}
        </div>
      );
    case 'shape':
      return <ShapeSvg item={item} scale={scale} />;
    case 'image':
      return <ItemImage item={item} documentId={documentId} guest={guest} />;
    case 'highlight':
      return (
        <svg
          width={bounds.w * scale}
          height={bounds.h * scale}
          style={{ display: 'block', mixBlendMode: 'multiply' }}
          aria-hidden="true"
        >
          {item.rects.map((r, i) => (
            <rect
              key={i}
              x={(r.x - bounds.x) * scale}
              y={(r.y - bounds.y) * scale}
              width={r.w * scale}
              height={r.h * scale}
              fill={item.color}
              opacity={0.5}
            />
          ))}
        </svg>
      );
    case 'ink':
      return (
        <svg
          width={bounds.w * scale}
          height={bounds.h * scale}
          style={{ display: 'block' }}
          aria-hidden="true"
        >
          {item.paths.map((p, i) => {
            const pts: string[] = [];
            for (let k = 0; k + 1 < p.length; k += 2) {
              pts.push(`${(p[k] - bounds.x) * scale},${(p[k + 1] - bounds.y) * scale}`);
            }
            return (
              <polyline
                key={i}
                points={pts.join(' ')}
                fill="none"
                stroke={item.color}
                strokeWidth={item.width * scale}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          })}
        </svg>
      );
    case 'redact':
      return (
        <svg
          width={bounds.w * scale}
          height={bounds.h * scale}
          style={{ display: 'block' }}
          aria-hidden="true"
        >
          {item.rects.map((r, i) => (
            <rect
              key={i}
              x={(r.x - bounds.x) * scale}
              y={(r.y - bounds.y) * scale}
              width={r.w * scale}
              height={r.h * scale}
              fill="#000000"
            />
          ))}
        </svg>
      );
  }
}

function geometryPatch(item: PdfItem): PdfItemPatch {
  if ('box' in item) return { box: item.box };
  if ('rects' in item) return { rects: item.rects };
  if ('paths' in item) return { paths: item.paths };
  return {};
}

type Drag =
  | { kind: 'move'; startX: number; startY: number; moved: boolean }
  | { kind: 'resize'; corner: Corner; startX: number; startY: number; origin: PdfBox };

function resizeBox(origin: PdfBox, corner: Corner, dx: number, dy: number): PdfBox {
  let left = origin.x;
  let top = origin.y;
  let right = origin.x + origin.w;
  let bottom = origin.y + origin.h;
  if (corner === 'nw' || corner === 'sw') left += dx;
  else right += dx;
  if (corner === 'nw' || corner === 'ne') top += dy;
  else bottom += dy;
  if (right - left < MIN_SIZE) {
    if (corner === 'nw' || corner === 'sw') left = right - MIN_SIZE;
    else right = left + MIN_SIZE;
  }
  if (bottom - top < MIN_SIZE) {
    if (corner === 'nw' || corner === 'ne') top = bottom - MIN_SIZE;
    else bottom = top + MIN_SIZE;
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

const MAX_TEXT_LENGTH = 5000;

/** In-place text editor; the schema caps a text item at 5000 characters, so the field does too. */
function TextEdit({
  item,
  scale,
  pageNumber,
  onText,
  onDone,
}: {
  item: Extract<PdfItem, { type: 'text' }>;
  scale: number;
  pageNumber: number;
  onText: (text: string) => void;
  onDone: (empty: boolean) => void;
}) {
  const [atLimit, setAtLimit] = useState(item.text.length >= MAX_TEXT_LENGTH);
  return (
    <>
      <textarea
        className="pdfe-item-edit"
        aria-label={`Text auf Seite ${pageNumber} bearbeiten`}
        aria-describedby={atLimit ? `pdfe-limit-${item.id}` : undefined}
        autoFocus
        maxLength={MAX_TEXT_LENGTH}
        defaultValue={item.text}
        style={{
          fontSize: item.fontSize * scale,
          fontWeight: item.bold ? 700 : 400,
          fontStyle: item.italic ? 'italic' : 'normal',
          textDecoration: item.underline ? 'underline' : 'none',
          color: item.color,
        }}
        onChange={(e) => {
          setAtLimit(e.target.value.length >= MAX_TEXT_LENGTH);
          onText(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.currentTarget.blur();
        }}
        onBlur={(e) => onDone(e.target.value === '')}
      />
      {atLimit && (
        <span id={`pdfe-limit-${item.id}`} role="status" className="pdfe-item-hint">
          Höchstens {MAX_TEXT_LENGTH} Zeichen.
        </span>
      )}
    </>
  );
}

function PdfItemView({
  item,
  page,
  view,
  ctx,
  pageNumber,
  selected,
  passive,
  remoteColors,
  documentId,
}: {
  item: PdfItem;
  page: PdfPageInfo;
  view: PdfPageView;
  ctx: PageLayerContext;
  pageNumber: number;
  selected: boolean;
  passive: boolean;
  remoteColors: string[];
  documentId?: string;
}) {
  const { ydoc, readOnly } = ctx;
  const editingId = usePdfItemUiStore((s) => s.editingId);
  const setEditingId = usePdfItemUiStore((s) => s.setEditingId);
  const sole = usePdfUiStore((s) => s.selection.length === 1);
  const drag = useRef<Drag | null>(null);
  // While dragging, the item is drawn from local state; Yjs gets ONE write on release.
  const [preview, setPreview] = useState<PdfItem | null>(null);
  const shown = preview ?? item;
  const bounds = itemBounds(shown);
  const scale = page.scale;
  const editing = editingId === item.id && item.type === 'text' && !readOnly;
  const boxed = item.type === 'text' || item.type === 'shape' || item.type === 'image';

  const select = (additive: boolean) => {
    const { selection, setSelection } = usePdfUiStore.getState();
    if (additive) {
      setSelection(
        selection.includes(item.id)
          ? selection.filter((i) => i !== item.id)
          : [...selection, item.id]
      );
    } else if (!(selection.length === 1 && selection[0] === item.id)) {
      setSelection([item.id]);
    }
  };

  const pageDelta = (
    e: { clientX: number; clientY: number },
    d: { startX: number; startY: number }
  ) => screenDeltaToPage(e.clientX - d.startX, e.clientY - d.startY, view);

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    select(e.shiftKey);
    if (readOnly || e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { kind: 'move', startX: e.clientX, startY: e.clientY, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.kind !== 'move') return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < DRAG_THRESHOLD) return;
    d.moved = true;
    const delta = pageDelta(e, d);
    setPreview({ ...item, ...translateItem(item, delta.x, delta.y) } as PdfItem);
  };
  const finish = () => {
    const d = drag.current;
    drag.current = null;
    if (d && (d.kind === 'resize' || d.moved) && preview) {
      // Only geometry changes while dragging: `box` (text/shape/image), `rects` or `paths`.
      updateItem(ydoc, item.id, geometryPatch(preview));
    }
    setPreview(null);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (readOnly) return;
    const step = e.shiftKey ? 10 : 1;
    const dir: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const move = dir[e.key];
    if (move) {
      e.preventDefault();
      const delta = screenDeltaToPage(move[0] * step * scale, move[1] * step * scale, view);
      updateItem(
        ydoc,
        item.id,
        translateItem(item, Math.round(delta.x * 100) / 100, Math.round(delta.y * 100) / 100)
      );
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      removeItem(ydoc, item.id);
      usePdfUiStore
        .getState()
        .setSelection(usePdfUiStore.getState().selection.filter((i) => i !== item.id));
    } else if (e.key === 'Enter' && item.type === 'text') {
      e.preventDefault();
      setEditingId(item.id);
    } else if (e.key === 'Escape') {
      usePdfUiStore.getState().setSelection([]);
    }
  };

  const style: CSSProperties = {
    left: bounds.x * scale,
    top: bounds.y * scale,
    width: bounds.w * scale,
    height: bounds.h * scale,
  };

  return (
    <>
      <div
        className="pdfe-item"
        style={style}
        data-passive={passive}
        data-selected={selected}
        data-item-id={item.id}
      >
        {editing && item.type === 'text' ? (
          <TextEdit
            item={item}
            scale={scale}
            pageNumber={pageNumber}
            onText={(text) => updateItem(ydoc, item.id, { text })}
            onDone={(empty) => {
              setEditingId(null);
              if (empty) removeItem(ydoc, item.id);
            }}
          />
        ) : (
          <>
            <div className="pdfe-item-body" aria-hidden="true">
              <ItemBody
                item={shown}
                bounds={bounds}
                scale={scale}
                documentId={documentId}
                guest={ctx.guest === true}
              />
            </div>
            <button
              type="button"
              className="pdfe-item-hit"
              aria-label={`${ITEM_KIND_LABEL[item.type]} auf Seite ${pageNumber}`}
              aria-pressed={selected}
              onFocus={() => select(false)}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={finish}
              onPointerCancel={() => {
                drag.current = null;
                setPreview(null);
              }}
              onDoubleClick={() => item.type === 'text' && !readOnly && setEditingId(item.id)}
              onKeyDown={onKeyDown}
            />
          </>
        )}
        {selected &&
          sole &&
          boxed &&
          !readOnly &&
          !editing &&
          CORNERS.map((corner) => (
            <span
              key={corner}
              className="pdfe-handle"
              data-testid={`pdfe-handle-${corner}`}
              aria-hidden="true"
              style={{
                left: corner.endsWith('w') ? 0 : '100%',
                top: corner.startsWith('n') ? 0 : '100%',
                cursor: corner === 'nw' || corner === 'se' ? 'nwse-resize' : 'nesw-resize',
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                drag.current = {
                  kind: 'resize',
                  corner,
                  startX: e.clientX,
                  startY: e.clientY,
                  origin: bounds,
                };
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (!d || d.kind !== 'resize') return;
                const delta = pageDelta(e, d);
                setPreview({
                  ...item,
                  box: resizeBox(d.origin, d.corner, delta.x, delta.y),
                } as PdfItem);
              }}
              onPointerUp={finish}
              onPointerCancel={() => {
                drag.current = null;
                setPreview(null);
              }}
            />
          ))}
      </div>
      {remoteColors.map((color, i) => (
        <div
          key={`${color}-${i}`}
          aria-hidden="true"
          className="pdfe-remote-frame"
          style={{
            left: bounds.x * scale - 3 - i * 3,
            top: bounds.y * scale - 3 - i * 3,
            width: bounds.w * scale + 6 + i * 6,
            height: bounds.h * scale + 6 + i * 6,
            border: `2px solid ${color}`,
          }}
        />
      ))}
    </>
  );
}

/** The item layer of one page, drawn in the unrotated page frame. */
export function OverlayLayer({ page, ctx }: { page: PdfPageInfo; ctx: PageLayerContext }) {
  const { id: documentId } = useParams<{ id: string }>();
  const tool = usePdfUiStore((s) => s.tool);
  const selection = usePdfUiStore((s) => s.selection);
  const remote = usePdfRemoteStore((s) => s.remote);
  const view: PdfPageView = {
    width: page.width,
    height: page.height,
    rotation: page.rotation,
    scale: page.scale,
  };
  const pageNumber = ctx.edits.pages.findIndex((p) => p.id === page.pageId) + 1;
  const items = ctx.edits.items.filter((i) => i.pageId === page.pageId);

  // A click outside an item, the toolbar and the panels clears the selection.
  useEffect(() => {
    if (selection.length === 0) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (
        target?.closest('.pdfe-item, [role="toolbar"], [data-pdfe-keep-selection], [role="dialog"]')
      )
        return;
      usePdfUiStore.getState().setSelection([]);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [selection.length]);

  const toolProps = { page, ctx, view };
  const drawing = !ctx.readOnly;
  return (
    <div className="pdfe-items" data-testid={`pdfe-items-${page.pageId}`}>
      {drawing && tool === 'text' && <TextTool {...toolProps} pageNumber={pageNumber} />}
      {drawing && tool === 'ink' && <InkTool {...toolProps} />}
      {drawing && tool === 'shape' && <ShapeTool {...toolProps} />}
      {drawing && tool === 'image' && <ImageTool {...toolProps} pageNumber={pageNumber} />}
      {drawing && tool === 'redact' && <RedactTool {...toolProps} />}
      {drawing && tool === 'highlight' && <HighlightTool {...toolProps} />}
      {items.map((item) => (
        <PdfItemView
          key={item.id}
          item={item}
          page={page}
          view={view}
          ctx={ctx}
          pageNumber={pageNumber}
          selected={selection.includes(item.id)}
          passive={tool !== 'select' && tool !== 'text'}
          remoteColors={remote.filter((r) => r.selection.includes(item.id)).map((r) => r.color)}
          documentId={documentId}
        />
      ))}
    </div>
  );
}
