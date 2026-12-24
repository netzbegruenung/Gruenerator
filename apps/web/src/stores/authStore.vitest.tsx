import { describe, expect, it } from 'vitest';

import {
  loadCreatorSession,
  saveCreatorSession,
} from '../features/image-studio/freitext/creatorSession';
import { useLastTranscriptionStore } from '../features/transkription/stores/lastTranscriptionStore';

import { useAuthStore } from './authStore';

describe('authStore.clearAuth', () => {
  it('drops the sharepic creator chat, so it never reaches the next account', () => {
    saveCreatorSession({
      userId: 'u1',
      messages: [{ id: 1, role: 'user', text: 'Ein Sharepic zum Klimaschutz' }],
      spec: null,
      attributions: [],
      brief: '',
      photos: [],
    });
    expect(loadCreatorSession('u1')).not.toBeNull();

    useAuthStore.getState().clearAuth('logout');

    expect(loadCreatorSession('u1')).toBeNull();
  });

  it('drops unsent chat drafts, so they never reach the next account', () => {
    // F0-Schlüssel aus packages/chat/src/lib/composerDrafts.ts.
    const key = 'gruenerator:chat-draft:thread-1';
    localStorage.setItem(key, JSON.stringify({ text: 'Halber Satz', savedAt: Date.now() }));

    useAuthStore.getState().clearAuth('logout');

    expect(localStorage.getItem(key)).toBeNull();
  });

  it('drops the last transcription, so it never reaches the next account', () => {
    useLastTranscriptionStore.setState({ last: { text: 'Vertraulich' } as never });
    useAuthStore.getState().clearAuth('authq-guest');
    expect(useLastTranscriptionStore.getState().last).not.toBeNull();
    useAuthStore.getState().clearAuth('logout');
    expect(useLastTranscriptionStore.getState().last).toBeNull();
    expect(localStorage.getItem('gruenerator-transkription')).not.toContain('Vertraulich');
  });

  it('keeps unsent chat drafts when the session merely expired', () => {
    const key = 'gruenerator:chat-draft:thread-2';
    localStorage.setItem(key, JSON.stringify({ text: 'Langer halber Text', savedAt: Date.now() }));

    useAuthStore.getState().clearAuth('authq-guest');

    expect(localStorage.getItem(key)).not.toBeNull();
    localStorage.removeItem(key);
  });
});
