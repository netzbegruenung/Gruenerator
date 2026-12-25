import { create } from 'zustand';

import { useAuthStore } from '../../stores/authStore';

/**
 * When the consent question for Sharepics zur Qualitätskontrolle is open.
 * Asked after a chat sharepic is saved, as long as the person has not decided
 * (`sharepic_quality_consent` null); closing without a choice asks again in the
 * next session, never twice in one.
 */
interface PromptState {
  open: boolean;
  dismissed: boolean;
  close: () => void;
}

export const useSharepicQualityPrompt = create<PromptState>()((set) => ({
  open: false,
  dismissed: false,
  close: () => set({ open: false, dismissed: true }),
}));

export function promptSharepicQualityConsent(): void {
  const user = useAuthStore.getState().user;
  if (!user || user.sharepic_quality_consent != null) return;
  const { open, dismissed } = useSharepicQualityPrompt.getState();
  if (open || dismissed) return;
  useSharepicQualityPrompt.setState({ open: true });
}
