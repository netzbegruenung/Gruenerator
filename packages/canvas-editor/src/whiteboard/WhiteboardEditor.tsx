import { BoardSurface } from '@ggraphic/editor/board';
import { useCallback } from 'react';

import './registerWhiteboard';
import { WhiteboardToolbar, type WhiteboardExportFormat } from './WhiteboardToolbar';

import type { BoardChromeApi } from '@ggraphic/editor/board';
import type { HocuspocusProvider } from '@hocuspocus/provider';
import type * as Y from 'yjs';

export interface WhiteboardEditorProps {
  ydoc: Y.Doc;
  provider: HocuspocusProvider | null;
  /** The page is only seeded by the surface after the first sync; pass the real state. */
  isSynced: boolean;
  readOnly: boolean;
  title: string;
  /** Hands the exported file to the host's download path. */
  onExported: (blob: Blob, format: WhiteboardExportFormat) => void;
}

export function WhiteboardEditor({
  ydoc,
  provider,
  isSynced,
  readOnly,
  title,
  onExported,
}: WhiteboardEditorProps) {
  const renderChrome = useCallback(
    (api: BoardChromeApi) => (
      <WhiteboardToolbar
        api={api}
        readOnly={readOnly}
        onExport={(format) => {
          void (format === 'png' ? api.exportPng() : api.exportPdf()).then((blob) => {
            if (blob) onExported(blob, format);
          });
        }}
      />
    ),
    [readOnly, onExported]
  );

  return (
    <div className="relative min-h-0 flex-1 bg-[var(--editor-canvas-bg)]">
      <BoardSurface
        ydoc={ydoc}
        provider={provider}
        isSynced={isSynced}
        readOnly={readOnly}
        label={`Whiteboard ${title}`}
        renderChrome={renderChrome}
      />
    </div>
  );
}
