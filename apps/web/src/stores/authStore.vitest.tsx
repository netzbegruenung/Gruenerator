import { describe, expect, it, vi } from 'vitest';

import apiClient from '../components/utils/apiClient';
import {
  loadCreatorSession,
  saveCreatorSession,
} from '../features/image-studio/freitext/creatorSession';
import { useLastTranscriptionStore } from '../features/transkription/stores/lastTranscriptionStore';

import { useAuthStore } from './authStore';

const discardMeetings = vi.hoisted(() => vi.fn<() => Promise<boolean>>());
vi.mock('../features/desktop/meetingSignOut', () => ({
  discardMeetingsBeforeSignOut: discardMeetings,
}));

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

describe('authStore.logout', () => {
  it('stays signed in when the person wants to keep their meeting recordings', async () => {
    vi.stubGlobal('__TAURI__', {});
    discardMeetings.mockResolvedValue(false);
    const post = vi.spyOn(apiClient, 'post').mockRejectedValue(new Error('offline'));
    useAuthStore.setState({ user: { id: 'u1' } as never, isAuthenticated: true });
    await useAuthStore.getState().logout();
    expect(discardMeetings).toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
    expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: true, isLoggingOut: false });
    vi.unstubAllGlobals();
  });
});
