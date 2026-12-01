import { type BoardChromeApi, type BoardTool } from '@ggraphic/editor/board';
import { setShapeToolKind } from '@ggraphic/editor/board';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  PiArrowUUpLeft,
  PiArrowUUpRight,
  PiDownloadSimple,
  PiMagnifyingGlass,
} from 'react-icons/pi';

import type { ShapeType } from '@ggraphic/core';

/** The tools in toolbar order, with their German names. Unknown tools follow after these. */
const TOOL_LABELS: Record<string, string> = {
  select: 'Auswahl',
  hand: 'Hand',
  text: 'Text',
  sticky: 'Haftnotiz',
  shape: 'Form',
  pen: 'Stift',
  connector: 'Verbinder',
  section: 'Bereich',
};
const TOOL_ORDER = Object.keys(TOOL_LABELS);

const SHAPES: ReadonlyArray<{ type: ShapeType; label: string }> = [
  { type: 'rect', label: 'Rechteck' },
  { type: 'rounded-rect', label: 'Abgerundetes Rechteck' },
  { type: 'circle', label: 'Kreis' },
  { type: 'triangle', label: 'Dreieck' },
  { type: 'diamond', label: 'Raute' },
  { type: 'hexagon', label: 'Sechseck' },
  { type: 'star', label: 'Stern' },
  { type: 'arrow', label: 'Pfeil' },
  { type: 'heart', label: 'Herz' },
];

const ZOOM_STEPS = [0.5, 1, 2] as const;

export type WhiteboardExportFormat = 'png' | 'pdf';

interface WhiteboardToolbarProps {
  api: BoardChromeApi;
  readOnly: boolean;
  onExport: (format: WhiteboardExportFormat) => void;
}

function orderTools(tools: readonly BoardTool[], readOnly: boolean): BoardTool[] {
  const visible = tools.filter((tool) => !readOnly || !tool.writes);
  const rank = (id: string) => {
    const index = TOOL_ORDER.indexOf(id);
    return index === -1 ? TOOL_ORDER.length : index;
  };
  return [...visible].sort((a, b) => rank(a.id) - rank(b.id));
}

const BAR =
  'pointer-events-auto flex items-center gap-1 rounded-xl border border-[var(--editor-border)] bg-[var(--editor-surface)] p-1 shadow-lg';
const BUTTON =
  'inline-flex size-9 items-center justify-center rounded-lg text-[var(--editor-text)] hover:bg-[var(--editor-surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--editor-accent)] disabled:cursor-not-allowed disabled:opacity-40';
const BUTTON_ACTIVE = 'bg-[var(--editor-active-bg)] text-[var(--editor-active-fg)]';
const POPOVER =
  'absolute z-10 min-w-40 rounded-lg border border-[var(--editor-border)] bg-[var(--editor-surface)] p-1 shadow-lg';
const MENU_ITEM =
  'flex w-full items-center justify-between gap-3 rounded-md px-3 py-1.5 text-left text-sm text-[var(--editor-text)] hover:bg-[var(--editor-surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--editor-accent)]';

/** A button that opens a small menu; Escape closes it and returns focus. */
function MenuButton({
  label,
  icon,
  disabled,
  placement,
  children,
}: {
  label: string;
  icon: ReactNode;
  disabled: boolean;
  placement: 'above-start' | 'above-end';
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    }
  };

  return (
    <div ref={rootRef} role="presentation" className="relative" onKeyDown={onKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        className={BUTTON}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        {icon}
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className={`${POPOVER} bottom-full mb-2 ${placement === 'above-end' ? 'right-0' : 'left-0'}`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function WhiteboardToolbar({ api, readOnly, onExport }: WhiteboardToolbarProps) {
  const tools = orderTools(api.tools, readOnly);
  const toolRefs = useRef(new Map<string, HTMLButtonElement>());
  const [shapeMenuOpen, setShapeMenuOpen] = useState(false);
  const shapeMenuId = useId();

  const focusable = tools.some((tool) => tool.id === api.activeToolId)
    ? api.activeToolId
    : (tools[0]?.id ?? '');

  const onToolbarKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    const target = event.target;
    if (!(target instanceof HTMLElement) || target.dataset.toolId === undefined) return;
    event.preventDefault();
    const ids = tools.map((tool) => tool.id);
    const current = ids.indexOf(target.dataset.toolId);
    let next = current;
    if (event.key === 'ArrowRight') next = (current + 1) % ids.length;
    if (event.key === 'ArrowLeft') next = (current - 1 + ids.length) % ids.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = ids.length - 1;
    const nextId = ids[next];
    if (nextId !== undefined) toolRefs.current.get(nextId)?.focus();
  };

  const zoomPercent = `${Math.round(api.camera.zoom * 100)} %`;

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-2 p-3">
      <div className="flex-1" />
      <div
        role="toolbar"
        aria-label="Whiteboard-Werkzeuge"
        aria-orientation="horizontal"
        className={BAR}
        onKeyDown={onToolbarKeyDown}
      >
        {tools.map((tool) => {
          const Icon = tool.icon;
          const label = TOOL_LABELS[tool.id] ?? tool.label();
          const active = tool.id === api.activeToolId;
          const isShape = tool.id === 'shape';
          return (
            <div key={tool.id} className="relative">
              <button
                type="button"
                ref={(node) => {
                  if (node) toolRefs.current.set(tool.id, node);
                  else toolRefs.current.delete(tool.id);
                }}
                data-tool-id={tool.id}
                className={`${BUTTON} ${active ? BUTTON_ACTIVE : ''}`}
                aria-label={label}
                aria-pressed={active}
                aria-keyshortcuts={tool.shortcut ? tool.shortcut.toUpperCase() : undefined}
                aria-haspopup={isShape ? 'menu' : undefined}
                aria-expanded={isShape ? shapeMenuOpen : undefined}
                aria-controls={isShape && shapeMenuOpen ? shapeMenuId : undefined}
                tabIndex={tool.id === focusable ? 0 : -1}
                title={tool.shortcut ? `${label} (${tool.shortcut.toUpperCase()})` : label}
                onClick={() => {
                  api.setActiveTool(tool.id);
                  if (isShape) setShapeMenuOpen((value) => !value);
                  else setShapeMenuOpen(false);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && shapeMenuOpen) setShapeMenuOpen(false);
                }}
              >
                <Icon size={20} />
              </button>
              {isShape && shapeMenuOpen && (
                <div
                  id={shapeMenuId}
                  role="menu"
                  aria-label="Formen"
                  className={`${POPOVER} bottom-full mb-2 left-1/2 -translate-x-1/2`}
                >
                  {SHAPES.map((shape) => (
                    <button
                      key={shape.type}
                      type="button"
                      role="menuitem"
                      className={MENU_ITEM}
                      onClick={() => {
                        setShapeToolKind(shape.type);
                        api.setActiveTool('shape');
                        setShapeMenuOpen(false);
                      }}
                    >
                      {shape.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="pointer-events-none flex flex-1 justify-end">
        <div className={BAR}>
          {!readOnly && (
            <>
              <button
                type="button"
                className={BUTTON}
                aria-label="Rückgängig"
                title="Rückgängig"
                disabled={!api.canUndo}
                onClick={api.undo}
              >
                <PiArrowUUpLeft size={20} />
              </button>
              <button
                type="button"
                className={BUTTON}
                aria-label="Wiederholen"
                title="Wiederholen"
                disabled={!api.canRedo}
                onClick={api.redo}
              >
                <PiArrowUUpRight size={20} />
              </button>
            </>
          )}
          <MenuButton
            label={`Zoom, aktuell ${zoomPercent}`}
            icon={<PiMagnifyingGlass size={20} />}
            disabled={false}
            placement="above-end"
          >
            {(close) => (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className={MENU_ITEM}
                  onClick={() => {
                    api.fitContent();
                    close();
                  }}
                >
                  Einpassen
                </button>
                {ZOOM_STEPS.map((step) => (
                  <button
                    key={step}
                    type="button"
                    role="menuitem"
                    className={MENU_ITEM}
                    onClick={() => {
                      api.zoomTo(step);
                      close();
                    }}
                  >
                    {Math.round(step * 100)} %
                  </button>
                ))}
              </>
            )}
          </MenuButton>
          <MenuButton
            label="Exportieren"
            icon={<PiDownloadSimple size={20} />}
            disabled={!api.canExport}
            placement="above-end"
          >
            {(close) => (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className={MENU_ITEM}
                  onClick={() => {
                    onExport('png');
                    close();
                  }}
                >
                  Als PNG
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={MENU_ITEM}
                  onClick={() => {
                    onExport('pdf');
                    close();
                  }}
                >
                  Als PDF
                </button>
              </>
            )}
          </MenuButton>
        </div>
      </div>
    </div>
  );
}
