import type { PdfEdits } from '@gruenerator/contracts';
import type { ComponentType } from 'react';
import type * as Y from 'yjs';

export type SidebarPanelId = 'properties' | 'fields' | 'comments' | 'chat';

export interface SidebarPanelProps {
  documentId: string;
  ydoc: Y.Doc;
  edits: PdfEdits;
  readOnly: boolean;
}

export const SIDEBAR_TABS: Record<'edit' | 'fill', { id: SidebarPanelId; label: string }[]> = {
  edit: [
    { id: 'properties', label: 'Eigenschaften' },
    { id: 'comments', label: 'Kommentare' },
    { id: 'chat', label: 'Chat' },
  ],
  fill: [
    { id: 'fields', label: 'Felder' },
    { id: 'comments', label: 'Kommentare' },
    { id: 'chat', label: 'Chat' },
  ],
};

const panels = new Map<SidebarPanelId, ComponentType<SidebarPanelProps>>();

/** Tasks 9 (properties), 11 (fields), 12 (comments) and 13b (chat) register their panel here. */
export function registerSidebarPanel(
  id: SidebarPanelId,
  component: ComponentType<SidebarPanelProps>
) {
  panels.set(id, component);
}

export function getSidebarPanel(id: SidebarPanelId): ComponentType<SidebarPanelProps> | null {
  return panels.get(id) ?? null;
}
