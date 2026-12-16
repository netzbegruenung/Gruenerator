/**
 * Which artifacts this turn's tools actually changed, and which ones the
 * phantom-edit guard watches (stripPhantomArtifactEdit, #4458).
 */
import type { ChatGraphState } from '../../../../agents/langgraph/ChatGraph/types.js';
import type { EditableArtifactKind } from '../outputSanity.js';
import type { PersistedStep } from './types.js';

const KIND_BY_TOOL: Readonly<Record<string, EditableArtifactKind>> = {
  sharepic: 'sharepic',
  edit_current_sharepic: 'sharepic',
  edit_sharepic: 'sharepic',
  create_sheet: 'sheet',
  edit_sheet: 'sheet',
  create_presentation: 'presentation',
  edit_presentation: 'presentation',
  create_document: 'document',
  create_board: 'board',
  create_explainable: 'explainable',
  edit_explainable: 'explainable',
  edit_document_text: 'document',
  generate_image: 'image',
  edit_image: 'image',
};

const KIND_BY_SURFACE: Readonly<Record<string, EditableArtifactKind>> = {
  doc: 'document',
  sheet: 'sheet',
  presentation: 'presentation',
  board: 'board',
  canvas: 'sharepic',
};

// add_card only asks (confirm card); these write — a two-step action's question
// (`needsConfirmation`) is filtered by changedSomething, its confirmed call counts.
const BOARD_WRITES = new Set([
  'edit_card',
  'move_card',
  'set_due',
  'assign',
  'add_column',
  'update_column',
  'move_column',
  'set_done_column',
  'delete_column',
  'archive_card',
  'restore_card',
  'delete_card',
  'set_labels',
  'add_checklist_item',
  'set_checklist_item',
  'link_document',
  'unlink_document',
  'comment_card',
  'add_field',
  'add_view',
  'rename_board',
  'delete_board',
  'add_note',
]);

function changedSomething(step: PersistedStep): boolean {
  if (step.ok === false) return false;
  const r = step.result ?? {};
  // A confirm question is not a change, and neither is an error in the body.
  return r.needsConfirmation !== true && r.error == null;
}

export function editedArtifactKinds(
  steps: readonly PersistedStep[],
  state: Pick<ChatGraphState, 'editToolSurface'> & Partial<Pick<ChatGraphState, 'generatedImage'>>
): Set<EditableArtifactKind> {
  const kinds = new Set<EditableArtifactKind>();
  // Der Einzeldurchlauf (`image`/`image_edit`) schreibt keinen Schritt, nur das Bild.
  if (state.generatedImage) kinds.add('image');
  for (const step of steps) {
    if (!changedSomething(step)) continue;
    const direct = KIND_BY_TOOL[step.toolName];
    if (direct) kinds.add(direct);
    if (step.toolName === 'edit_document' && state.editToolSurface) {
      const surface = KIND_BY_SURFACE[state.editToolSurface];
      if (surface) kinds.add(surface);
    }
    if (step.toolName === 'boards_tasks' && BOARD_WRITES.has(String(step.args?.action))) {
      kinds.add('board');
    }
  }
  return kinds;
}

/** Sharepic always (as before); the rest only when the thread really has one. */
export function guardedArtifactKinds(
  state: Pick<ChatGraphState, 'threadArtifacts' | 'editToolSurface' | 'lastToolContext'>
): Set<EditableArtifactKind> {
  const kinds = new Set<EditableArtifactKind>(['sharepic']);
  for (const a of [
    ...(state.threadArtifacts ?? []),
    ...(state.lastToolContext ? [state.lastToolContext] : []),
  ]) {
    if (
      a.kind === 'sheet' ||
      a.kind === 'presentation' ||
      a.kind === 'document' ||
      a.kind === 'board' ||
      a.kind === 'explainable' ||
      a.kind === 'image'
    ) {
      kinds.add(a.kind);
    }
  }
  const surface = state.editToolSurface ? KIND_BY_SURFACE[state.editToolSurface] : null;
  if (surface) kinds.add(surface);
  return kinds;
}
