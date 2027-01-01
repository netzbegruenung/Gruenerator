import { type RecipeUsed } from '@gruenerator/contracts';
import { isSocialRecipe } from '@gruenerator/shared/agents';
import { getContractsClient } from '@gruenerator/shared/api';
import { create } from 'zustand';

import { useAuthStore } from '../../stores/authStore';

import { IS_GRUENERATOR } from '@/config/product';

/**
 * When the consent question for the Friends-Community is open. Asked after the
 * first chat sharepic or the first copied social post, as long as the person has
 * not decided (`friends_share_consent` null); closing without a choice asks again
 * in the next session, never twice in one.
 */
interface PromptState {
  open: boolean;
  dismissed: boolean;
  close: () => void;
}

export const useFriendsSharePrompt = create<PromptState>()((set) => ({
  open: false,
  dismissed: false,
  close: () => set({ open: false, dismissed: true }),
}));

export function promptFriendsShareConsent(): void {
  const user = useAuthStore.getState().user;
  if (!IS_GRUENERATOR || !user || user.friends_share_consent != null) return;
  const { open, dismissed } = useFriendsSharePrompt.getState();
  if (open || dismissed) return;
  useFriendsSharePrompt.setState({ open: true });
}

/**
 * Someone copied a chat answer. With consent its id goes to the server, which
 * decides alone whether it is a shareable post; undecided, a copied social post
 * brings up the question. The post that triggers the question is not shared.
 */
export function handleAnswerCopied(answer: {
  messageId: string;
  recipes: readonly Pick<RecipeUsed, 'mention' | 'source'>[];
}): void {
  if (useAuthStore.getState().user?.friends_share_consent === true) {
    void getContractsClient()
      .friends.shareToCommunity({ body: { messageId: answer.messageId } })
      // swallow-ok: the copy worked; sharing must never get in its way.
      .catch(() => {});
    return;
  }
  if (answer.recipes.some((r) => r.source !== 'user' && isSocialRecipe(r.mention))) {
    promptFriendsShareConsent();
  }
}
