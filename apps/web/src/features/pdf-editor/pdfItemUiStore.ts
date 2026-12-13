import { create } from 'zustand';

import type { PdfItem } from '@gruenerator/contracts';

export type PdfShapeKind = Extract<PdfItem, { type: 'shape' }>['shape'];

interface PdfItemUiState {
  /** The text item whose text is being typed right now. */
  editingId: string | null;
  /** Shape the Formen tool draws next. */
  shapeKind: PdfShapeKind;
  setEditingId: (id: string | null) => void;
  setShapeKind: (kind: PdfShapeKind) => void;
}

export const usePdfItemUiStore = create<PdfItemUiState>()((set) => ({
  editingId: null,
  shapeKind: 'rect',
  setEditingId: (editingId) => set({ editingId }),
  setShapeKind: (shapeKind) => set({ shapeKind }),
}));
