/**
 * Ungesendeter Composer-Text je Thread. Läuft in der jsdom-Lane, weil die
 * Speicherung `localStorage` braucht.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import {
  clearAllDrafts,
  clearDraft,
  DRAFT_KEY_PREFIX,
  DRAFT_MAX_AGE_MS,
  loadDraft,
  offerDraft,
  saveDraft,
} from './composerDrafts';

beforeEach(() => {
  localStorage.clear();
});

describe('composerDrafts', () => {
  it('offerDraft legt einen Entwurf nur in einen leeren Thread', () => {
    expect(offerDraft('a', 'Vorschlag')).toBe(true);
    expect(loadDraft('a')).toBe('Vorschlag');
    saveDraft('b', 'Mein Text');
    expect(offerDraft('b', 'Vorschlag')).toBe(false);
    expect(loadDraft('b')).toBe('Mein Text');
  });

  it('offerDraft ersetzt ein unberührtes Angebot, aber kein überarbeitetes', () => {
    offerDraft('a', 'Erster Vorschlag');
    expect(offerDraft('a', 'Zweiter Vorschlag')).toBe(true);
    expect(loadDraft('a')).toBe('Zweiter Vorschlag');
    saveDraft('a', 'Zweiter Vorschlag, von mir ergänzt');
    expect(offerDraft('a', 'Dritter Vorschlag')).toBe(false);
  });

  it('saveDraft then loadDraft returns the text', () => {
    saveDraft('t1', 'Halbfertiger Gedanke');
    expect(loadDraft('t1')).toBe('Halbfertiger Gedanke');
    expect(loadDraft('t2')).toBeNull();
  });

  it("saveDraft with '' removes the key", () => {
    saveDraft('t1', 'x');
    saveDraft('t1', '');
    expect(localStorage.getItem(`${DRAFT_KEY_PREFIX}t1`)).toBeNull();
    expect(loadDraft('t1')).toBeNull();
  });

  it('loadDraft drops a draft older than DRAFT_MAX_AGE_MS and returns null', () => {
    saveDraft('t1', 'alt', 1_000);
    expect(loadDraft('t1', 1_000 + DRAFT_MAX_AGE_MS - 1)).toBe('alt');
    expect(loadDraft('t1', 1_000 + DRAFT_MAX_AGE_MS + 1)).toBeNull();
    expect(localStorage.getItem(`${DRAFT_KEY_PREFIX}t1`)).toBeNull();
  });

  it('treats broken JSON as no draft', () => {
    localStorage.setItem(`${DRAFT_KEY_PREFIX}t1`, '{kaputt');
    expect(loadDraft('t1')).toBeNull();
  });

  it('clearDraft removes one thread only', () => {
    saveDraft('t1', 'a');
    saveDraft('t2', 'b');
    clearDraft('t1');
    expect(loadDraft('t1')).toBeNull();
    expect(loadDraft('t2')).toBe('b');
  });

  it('clearAllDrafts removes only keys with DRAFT_KEY_PREFIX', () => {
    saveDraft('t1', 'a');
    saveDraft('t2', 'b');
    localStorage.setItem('gruenerator-chat-renderer', 'legacy');
    clearAllDrafts();
    expect(loadDraft('t1')).toBeNull();
    expect(loadDraft('t2')).toBeNull();
    expect(localStorage.getItem('gruenerator-chat-renderer')).toBe('legacy');
  });
});
