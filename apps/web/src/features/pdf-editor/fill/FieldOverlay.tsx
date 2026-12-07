import { type PdfBox, type PdfFieldDef } from '@gruenerator/contracts';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

import { toPageSpace } from '../geometry';
import { moveFieldBox } from '../mutations/fields';
import { type PageLayerContext, type PdfPageInfo } from '../pageLayers';
import { usePdfUiStore } from '../pdfUiStore';

import { fieldStatus } from './fieldProgress';
import { useFillStore } from './fillStore';

/** Smallest field edge in PDF points, for the drag and the typed size alike. */
export const MIN_FIELD_SIZE = 8;

type Drag = {
  kind: 'move' | 'resize';
  start: { x: number; y: number };
  origin: PdfBox;
};

function displayValue(def: PdfFieldDef, value: string): string {
  if (def.kind === 'checkbox') return value === 'true' ? '✓' : '';
  if (def.kind === 'signature') return value ? 'Unterschrift' : '';
  return value;
}

function FieldBox({
  def,
  page,
  ctx,
}: {
  def: PdfFieldDef;
  page: PdfPageInfo;
  ctx: PageLayerContext;
}) {
  const state = ctx.edits.fieldStates[def.id] ?? null;
  const pendingIds = useFillStore((s) => s.pendingIds);
  const focusedId = useFillStore((s) => s.focusedFieldId);
  const setFocused = useFillStore((s) => s.setFocused);
  const remote = useFillStore((s) => s.remotes.find((r) => r.fieldId === def.id) ?? null);
  const reveal = useFillStore((s) => s.revealRequest);
  const ref = useRef<HTMLButtonElement>(null);
  const [drag, setDrag] = useState<{ box: PdfBox } | null>(null);
  const dragRef = useRef<Drag | null>(null);

  const status = fieldStatus(def, state, pendingIds);
  const movable = def.origin === 'anchor' && !ctx.readOnly;
  const box = drag?.box ?? def.box;

  useEffect(() => {
    if (reveal?.fieldId === def.id) ref.current?.scrollIntoView?.({ block: 'center' });
  }, [reveal, def.id]);

  const toPage = (e: PointerEvent<HTMLElement>) => {
    const sheet = ref.current?.closest('.pdfe-overlay')?.getBoundingClientRect();
    return toPageSpace(
      { x: e.clientX - (sheet?.left ?? 0), y: e.clientY - (sheet?.top ?? 0) },
      { width: page.width, height: page.height, rotation: page.rotation, scale: page.scale }
    );
  };

  const begin = (kind: Drag['kind']) => (e: PointerEvent<HTMLElement>) => {
    if (!movable) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = { kind, start: toPage(e), origin: def.box };
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const p = toPage(e);
    const dx = p.x - d.start.x;
    const dy = p.y - d.start.y;
    setDrag({
      box:
        d.kind === 'move'
          ? { ...d.origin, x: d.origin.x + dx, y: d.origin.y + dy }
          : {
              ...d.origin,
              w: Math.max(MIN_FIELD_SIZE, d.origin.w + dx),
              h: Math.max(MIN_FIELD_SIZE, d.origin.h + dy),
            },
    });
  };
  const end = () => {
    if (dragRef.current && drag) moveFieldBox(ctx.ydoc, def.id, drag.box);
    dragRef.current = null;
    setDrag(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!movable) return;
    const step = e.shiftKey ? 10 : 1;
    const d = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }[e.key];
    if (!d) return;
    e.preventDefault();
    moveFieldBox(ctx.ydoc, def.id, { ...def.box, x: def.box.x + d[0]!, y: def.box.y + d[1]! });
  };

  const ownFocus = focusedId === def.id;
  const outline = remote
    ? `2px solid ${remote.color}`
    : status === 'check'
      ? '2px dashed var(--grey-800)'
      : status === 'fill'
        ? '2px dashed var(--primary-500)'
        : '2px solid var(--primary-600)';

  return (
    <button
      type="button"
      ref={ref}
      aria-label={`${def.label}${status === 'check' ? ', Position prüfen' : ''}`}
      data-field-id={def.id}
      data-status={status}
      className="absolute box-border overflow-hidden flex items-center justify-start text-left text-[0.75rem] leading-tight text-black bg-white/60"
      style={{
        left: box.x * page.scale,
        top: box.y * page.scale,
        width: box.w * page.scale,
        height: box.h * page.scale,
        outline,
        outlineOffset: ownFocus ? 2 : 0,
        cursor: movable ? 'move' : 'pointer',
        fontSize: Math.max(8, Math.min(14, box.h * page.scale * 0.6)),
        touchAction: movable ? 'none' : 'auto',
      }}
      onFocus={() => setFocused(def.id)}
      onBlur={() => setFocused(null)}
      onClick={() => useFillStore.getState().reveal(def.id)}
      onKeyDown={onKeyDown}
      onPointerDown={begin('move')}
      onPointerMove={move}
      onPointerUp={end}
    >
      {/* Left-aligned with the same 2 pt inset the export draws with. */}
      <span className="truncate text-left" style={{ paddingLeft: 2 * page.scale }}>
        {displayValue(def, state?.value ?? '')}
      </span>
      {remote && (
        <span
          className="absolute -top-4 left-0 px-1 text-[0.625rem] text-white whitespace-nowrap rounded-sm"
          style={{ background: remote.color }}
        >
          {remote.name}
        </span>
      )}
      {movable && (
        <span
          aria-hidden="true"
          data-resize
          className="absolute right-0 bottom-0 w-2 h-2 bg-grey-800"
          style={{ cursor: 'nwse-resize' }}
          onPointerDown={begin('resize')}
        />
      )}
    </button>
  );
}

/** The field boxes of one page; only in "Ausfüllen". */
export function FieldLayer({ page, ctx }: { page: PdfPageInfo; ctx: PageLayerContext }) {
  const mode = usePdfUiStore((s) => s.mode);
  if (mode !== 'fill') return null;
  const fields = ctx.edits.fields.filter((f) => f.pageId === page.pageId);
  if (fields.length === 0) return null;
  return (
    <>
      {fields.map((def) => (
        <FieldBox key={def.id} def={def} page={page} ctx={ctx} />
      ))}
    </>
  );
}
