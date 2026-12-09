import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { WhiteboardEditor } from './WhiteboardEditor';

import type { BoardChromeApi, BoardSurfaceProps } from '@ggraphic/editor/board';

const surface = vi.hoisted(() => ({ props: null as BoardSurfaceProps | null }));
const exportPdf = vi.hoisted(() => vi.fn(async () => new Blob(['%PDF'])));

// The tagged PDF itself is ggraphic's (Movm/ggraphic#279, with its own tests); what the host owes
// it is a font a PDF can embed, the document language and the title.
vi.mock('@ggraphic/editor/board', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  BoardSurface: (props: BoardSurfaceProps) => {
    surface.props = props;
    return (
      <>{props.renderChrome({ exportPdf, exportPng: vi.fn() } as unknown as BoardChromeApi)}</>
    );
  },
}));
vi.mock('./WhiteboardToolbar', () => ({
  WhiteboardToolbar: ({ onExport }: { onExport: (format: 'png' | 'pdf') => void }) => (
    <button type="button" onClick={() => onExport('pdf')}>
      PDF
    </button>
  ),
}));

describe('WhiteboardEditor PDF export', () => {
  it('draws in Raleway and exports with the language and title', async () => {
    const onExported = vi.fn();
    render(
      <WhiteboardEditor
        ydoc={new Y.Doc()}
        provider={null}
        isSynced
        readOnly={false}
        title="Klausur 2027"
        lang="de-AT"
        onExported={onExported}
      />
    );
    // `sans-serif` (the default) has no font file, and the board's PDF falls back to a picture.
    expect(surface.props?.fontFamily).toBe('Raleway');

    fireEvent.click(screen.getByRole('button', { name: 'PDF' }));
    expect(exportPdf).toHaveBeenCalledWith({ lang: 'de-AT', title: 'Klausur 2027' });
    await waitFor(() => expect(onExported).toHaveBeenCalledWith(expect.any(Blob), 'pdf'));
  });
});
