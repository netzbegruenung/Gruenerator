import { create } from 'zustand';

export const PDF_ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

export type PdfEditorMode = 'edit' | 'fill';

/** Tool ids are registered by the tool tasks; the page itself only needs `'select'`. */
export type PdfToolId = string;

interface PdfUiState {
  mode: PdfEditorMode;
  tool: PdfToolId;
  selection: string[];
  zoom: number;
  setMode: (mode: PdfEditorMode) => void;
  setTool: (tool: PdfToolId) => void;
  setSelection: (selection: string[]) => void;
  setZoom: (zoom: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
}

const initial = { mode: 'edit' as PdfEditorMode, tool: 'select', selection: [], zoom: 1 };

export const usePdfUiStore = create<PdfUiState>()((set, get) => ({
  ...initial,
  setMode: (mode) => set({ mode, tool: 'select', selection: [] }),
  setTool: (tool) => set({ tool }),
  setSelection: (selection) => set({ selection }),
  setZoom: (zoom) => set({ zoom }),
  zoomIn: () => {
    const next = PDF_ZOOM_STEPS.find((z) => z > get().zoom);
    if (next) set({ zoom: next });
  },
  zoomOut: () => {
    const prev = [...PDF_ZOOM_STEPS].reverse().find((z) => z < get().zoom);
    if (prev) set({ zoom: prev });
  },
  reset: () => set({ ...initial }),
}));
