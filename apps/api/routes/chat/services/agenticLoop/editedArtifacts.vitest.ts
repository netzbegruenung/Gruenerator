import { describe, expect, it } from 'vitest';

import { editedArtifactKinds, guardedArtifactKinds } from './editedArtifacts.js';

import type { PersistedStep } from './types.js';
import type { ChatGraphState } from '../../../../agents/langgraph/ChatGraph/types.js';

const step = (toolName: string, over: Partial<PersistedStep> = {}): PersistedStep => ({
  toolCallId: toolName,
  toolName,
  args: {},
  result: { ok: true },
  ...over,
});

describe('editedArtifactKinds', () => {
  it('counts successful writes per kind', () => {
    const kinds = editedArtifactKinds(
      [step('edit_sheet'), step('edit_presentation'), step('edit_sharepic')],
      {}
    );
    expect([...kinds].sort()).toEqual(['presentation', 'sharepic', 'sheet']);
  });

  it('does not count failures, confirm questions or reads', () => {
    const kinds = editedArtifactKinds(
      [
        step('edit_sheet', { ok: false }),
        step('edit_presentation', { result: { needsConfirmation: true, note: '?' } }),
        step('read_sheet'),
        step('boards_tasks', { args: { action: 'add_card' } }),
      ],
      {}
    );
    expect(kinds.size).toBe(0);
  });

  it('counts an image from the loop tools or from the single-pass state', () => {
    expect([...editedArtifactKinds([step('edit_image')], {})]).toEqual(['image']);
    expect([...editedArtifactKinds([step('generate_image')], {})]).toEqual(['image']);
    expect([...editedArtifactKinds([step('edit_image', { ok: false })], {})]).toEqual([]);
    expect([
      ...editedArtifactKinds([], {
        generatedImage: { url: '/x.png' } as ChatGraphState['generatedImage'],
      }),
    ]).toEqual(['image']);
  });

  it('maps board writes and edit_document by surface', () => {
    expect([
      ...editedArtifactKinds([step('boards_tasks', { args: { action: 'move_card' } })], {}),
    ]).toEqual(['board']);
    expect([
      ...editedArtifactKinds([step('boards_tasks', { args: { action: 'add_column' } })], {}),
    ]).toEqual(['board']);
    for (const action of [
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
    ]) {
      expect([...editedArtifactKinds([step('boards_tasks', { args: { action } })], {})]).toEqual([
        'board',
      ]);
    }
    expect([...editedArtifactKinds([step('edit_document')], { editToolSurface: 'sheet' })]).toEqual(
      ['sheet']
    );
  });
});

describe('guardedArtifactKinds', () => {
  it('always guards sharepics, others only when the thread has them', () => {
    expect([...guardedArtifactKinds({})]).toEqual(['sharepic']);
    const state = {
      threadArtifacts: [{ kind: 'sheet' }, { kind: 'pdf' }],
      editToolSurface: 'presentation',
    } as unknown as ChatGraphState;
    expect([...guardedArtifactKinds(state)].sort()).toEqual(['presentation', 'sharepic', 'sheet']);
  });
});

describe('guardedArtifactKinds — lastToolContext', () => {
  it('guards a document only lastToolContext knows (save_as_doc)', () => {
    const state = { lastToolContext: { kind: 'document', ref: 'd1' } } as unknown as ChatGraphState;
    expect(guardedArtifactKinds(state).has('document')).toBe(true);
  });

  it('guards an image once the thread has one', () => {
    const state = {
      lastToolContext: { kind: 'image', ref: '/x.png' },
    } as unknown as ChatGraphState;
    expect(guardedArtifactKinds(state).has('image')).toBe(true);
  });
});
