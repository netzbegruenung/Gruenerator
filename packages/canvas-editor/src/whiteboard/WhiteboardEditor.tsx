import { BoardSurface } from '@ggraphic/editor/board';
import { useCanvasStoreSelector } from '@ggraphic/editor/store';
import { announce } from '@gruenerator/ui';
import { useCallback, type ReactNode } from 'react';

import './registerWhiteboard';
import { WhiteboardToolbar, type WhiteboardExportFormat } from './WhiteboardToolbar';

import type { BoardChromeApi } from '@ggraphic/editor/board';
import type { HocuspocusProvider } from '@hocuspocus/provider';
import type * as Y from 'yjs';

/**
 * What the host's overlay gets to draw over the board: where elements are on screen now (it
 * re-renders on every camera change and element move) and what is selected.
 */
export interface WhiteboardOverlayApi {
  elementScreenRect: BoardChromeApi['elementScreenRect'];
  camera: BoardChromeApi['camera'];
  /** The selected element when exactly one is selected, else null. */
  selectedElementId: string | null;
  readOnly: boolean;
}

function OverlaySlot({
  api,
  readOnly,
  render,
}: {
  api: BoardChromeApi;
  readOnly: boolean;
  render: (overlay: WhiteboardOverlayApi) => ReactNode;
}) {
  const selectedElementId = useCanvasStoreSelector((s) => s.selectedElement);
  return (
    <>
      {render({
        elementScreenRect: api.elementScreenRect,
        camera: api.camera,
        selectedElementId,
        readOnly,
      })}
    </>
  );
}

export interface WhiteboardEditorProps {
  ydoc: Y.Doc;
  provider: HocuspocusProvider | null;
  /** The page is only seeded by the surface after the first sync; pass the real state. */
  isSynced: boolean;
  readOnly: boolean;
  title: string;
  /** Language of the board's texts (BCP 47, e.g. `de-AT`); the PDF export writes it as `/Lang`. */
  lang: string;
  /** Hands the exported file to the host's download path. */
  onExported: (blob: Blob, format: WhiteboardExportFormat) => void;
  /** The host draws over the board (comment pins …); the layer itself lets pointer events through. */
  renderOverlay?: (overlay: WhiteboardOverlayApi) => ReactNode;
}

export function WhiteboardEditor({
  ydoc,
  provider,
  isSynced,
  readOnly,
  title,
  lang,
  onExported,
  renderOverlay,
}: WhiteboardEditorProps) {
  const renderChrome = useCallback(
    (api: BoardChromeApi) => (
      <>
        <WhiteboardToolbar
          api={api}
          readOnly={readOnly}
          onExport={(format) => {
            void (format === 'png' ? api.exportPng() : api.exportPdf({ lang, title })).then(
              (blob) => {
                if (blob) onExported(blob, format);
              }
            );
          }}
        />
        {renderOverlay ? (
          <OverlaySlot api={api} readOnly={readOnly} render={renderOverlay} />
        ) : null}
      </>
    ),
    [readOnly, lang, title, onExported, renderOverlay]
  );

  return (
    <div className="relative min-h-0 flex-1 bg-[var(--editor-canvas-bg)]">
      <BoardSurface
        ydoc={ydoc}
        provider={provider}
        isSynced={isSynced}
        readOnly={readOnly}
        label={`Whiteboard ${title}`}
        // The app's one live region; without it the board says nothing about deletions,
        // new elements, moves or the selection (WCAG 4.1.3).
        announce={announce}
        renderChrome={renderChrome}
        // Raleway has page @font-face rules in apps/web, so the PDF export can embed it and
        // write the texts as tagged text; with the default `sans-serif` the PDF is a picture.
        fontFamily="Raleway"
      />
    </div>
  );
}
