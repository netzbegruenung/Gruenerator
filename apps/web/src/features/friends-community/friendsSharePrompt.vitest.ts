import { beforeEach, describe, expect, it, vi } from 'vitest';

const shareToCommunity = vi.hoisted(() => vi.fn());
vi.mock('@gruenerator/shared/api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getContractsClient: () => ({ friends: { shareToCommunity } }),
}));

import { useAuthStore } from '../../stores/authStore';

import { handleAnswerCopied, useFriendsSharePrompt } from './friendsSharePrompt';

const SOCIAL = [{ mention: 'instagram' }];
const signIn = (consent: boolean | null) =>
  useAuthStore.setState({ user: { id: 'u1', friends_share_consent: consent } as never });
const isOpen = () => useFriendsSharePrompt.getState().open;

describe('handleAnswerCopied', () => {
  beforeEach(() => {
    shareToCommunity.mockReset().mockResolvedValue({ status: 204 });
    useFriendsSharePrompt.setState({ open: false, dismissed: false });
  });

  it('asks after a copied social post and does not send that one', () => {
    signIn(null);
    handleAnswerCopied({ messageId: 'm1', recipes: SOCIAL });
    expect(isOpen()).toBe(true);
    expect(shareToCommunity).not.toHaveBeenCalled();
  });

  it('does not ask after any other answer', () => {
    signIn(null);
    handleAnswerCopied({ messageId: 'm1', recipes: [] });
    handleAnswerCopied({ messageId: 'm1', recipes: [{ mention: 'instagram', source: 'user' }] });
    expect(isOpen()).toBe(false);
  });

  it('stays quiet after a no', () => {
    signIn(false);
    handleAnswerCopied({ messageId: 'm1', recipes: SOCIAL });
    expect(isOpen()).toBe(false);
    expect(shareToCommunity).not.toHaveBeenCalled();
  });

  it('sends only the id with consent, and a failure stays silent', () => {
    signIn(true);
    shareToCommunity.mockRejectedValue(new Error('offline'));
    handleAnswerCopied({ messageId: 'm1', recipes: SOCIAL });
    expect(shareToCommunity).toHaveBeenCalledWith({ body: { messageId: 'm1' } });
  });
});
