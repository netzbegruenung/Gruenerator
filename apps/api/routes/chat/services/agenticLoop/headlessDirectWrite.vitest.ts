import { describe, it, expect, vi } from 'vitest';

import type {
  ChatGraphState,
  PendingAction,
} from '../../../../agents/langgraph/ChatGraph/types.js';

import {
  HEADLESS_DIRECT_WRITE_TYPES,
  isHeadlessDirectWrite,
  maybeRunHeadlessDirectWrite,
} from './headlessDirectWrite.js';

function makeState(headlessAllowWrites?: boolean): ChatGraphState {
  return { headlessAllowWrites } as ChatGraphState;
}

function makePending(type: PendingAction['type']): PendingAction {
  return {
    actionId: 'action_test',
    threadId: '',
    userId: 'user-1',
    title: 'Test',
    preview: 'Test',
    createdAt: Date.now(),
    type,
    payload: {},
  } as PendingAction;
}

describe('isHeadlessDirectWrite', () => {
  it('trifft nur headless + Opt-in + Create-Typ', () => {
    const state = makeState(true);
    expect(isHeadlessDirectWrite(state, null, 'modify_board')).toBe(true);
    expect(isHeadlessDirectWrite(state, null, 'create_group')).toBe(true);
    expect(isHeadlessDirectWrite(state, null, 'create_recurring_task')).toBe(true);
    expect(isHeadlessDirectWrite(state, null, 'add_cloud_connection')).toBe(true);
    expect(isHeadlessDirectWrite(state, null, 'attach_wolke_folder')).toBe(true);
  });

  it('verweigert Löschen/Teilen/Veröffentlichen auch mit Opt-in', () => {
    const state = makeState(true);
    for (const type of [
      'share_doc',
      'share_notebook',
      'share_user_agent',
      'share_text_form',
      'set_notebook_visibility',
      'set_group_visibility',
      'add_project_text',
      'join_group',
      'create_antragsgruen_site',
      'create_antragsgruen_motion',
      'set_antragsgruen_agenda',
      'edit_doc_text',
      'apply_canvas_deck_edit',
      'save_as_doc',
      'modify_doc',
    ] as const) {
      expect(isHeadlessDirectWrite(state, null, type)).toBe(false);
      expect(HEADLESS_DIRECT_WRITE_TYPES.has(type)).toBe(false);
    }
  });

  it('trifft nicht im interaktiven Chat (Thread vorhanden)', () => {
    expect(isHeadlessDirectWrite(makeState(true), 'thread-1', 'modify_board')).toBe(false);
  });

  it('trifft nicht ohne Opt-in', () => {
    expect(isHeadlessDirectWrite(makeState(false), null, 'modify_board')).toBe(false);
    expect(isHeadlessDirectWrite(makeState(undefined), null, 'modify_board')).toBe(false);
  });
});

describe('maybeRunHeadlessDirectWrite', () => {
  it('gibt null zurück, wenn der Confirm-Pfad greifen soll', async () => {
    const execute = vi.fn();
    expect(
      await maybeRunHeadlessDirectWrite(
        makeState(false),
        null,
        makePending('modify_board'),
        execute
      )
    ).toBeNull();
    expect(
      await maybeRunHeadlessDirectWrite(
        makeState(true),
        'thread-1',
        makePending('modify_board'),
        execute
      )
    ).toBeNull();
    expect(execute).not.toHaveBeenCalled();
  });

  it('führt die Aktion direkt aus und liefert die Notiz', async () => {
    const execute = vi.fn().mockResolvedValue({ message: 'Karte angelegt.', url: '/boards/b1' });
    const res = await maybeRunHeadlessDirectWrite(
      makeState(true),
      null,
      makePending('modify_board'),
      execute
    );
    expect(res).toEqual({ ok: true, note: 'Karte angelegt.', url: '/boards/b1' });
    expect(execute).toHaveBeenCalledOnce();
  });

  it('bildet ConfirmActionRefusal auf ein lesbares error ab', async () => {
    const refusal = new Error('Du kannst in diesem Projekt nichts anlegen.');
    refusal.name = 'ConfirmActionRefusal';
    const execute = vi.fn().mockRejectedValue(refusal);
    const res = await maybeRunHeadlessDirectWrite(
      makeState(true),
      null,
      makePending('create_group'),
      execute
    );
    expect(res).toEqual({ error: 'Du kannst in diesem Projekt nichts anlegen.' });
  });

  it('bildet technische Rohfehler nicht ungefiltert ab', async () => {
    const execute = vi
      .fn()
      .mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:5432\npg: connection lost'));
    const res = await maybeRunHeadlessDirectWrite(
      makeState(true),
      null,
      makePending('add_cloud_connection'),
      execute
    );
    // Technischer Rohtext wird von den Failure-Regeln kuratiert, nie 1:1 durchgereicht.
    expect(res).toEqual({
      error:
        'Der Dienst ist gerade überlastet oder nicht erreichbar. Bitte versuche es in einem Moment erneut.',
    });
  });
});
