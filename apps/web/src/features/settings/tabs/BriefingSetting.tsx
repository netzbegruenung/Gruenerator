/**
 * Tagesbriefing — the opt-in for the first chat message of the day.
 *
 * A row in Allgemein → „Funktionen" since 03.12.2026; from 11.11.2026 it had
 * its own tab, before that it sat above the memory list, where it read as a
 * memory setting. It is not one — it decides whether the Grünerator writes
 * first, and nothing in it is remembered. What the briefing contains is said
 * in the row's catalog description.
 */
import { requestDailyBriefingNow } from '@gruenerator/chat';
import { Switch, useAnnouncement } from '@gruenerator/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import SettingsRow from '../components/SettingsRow';

import { QUERY_KEYS, useProfile } from '@/features/auth/hooks/useProfileData';
import { profileApiService, type Profile } from '@/features/auth/services/profileApiService';
import { useAuthStore } from '@/stores/authStore';

export default function BriefingSetting() {
  const userId = useAuthStore((s) => s.user?.id);
  const queryClient = useQueryClient();
  const { data: profileData } = useProfile(userId);
  const profile = profileData as Profile | undefined;
  const enabled = profile?.proactive_briefing_enabled ?? false;
  const [error, setError] = useState<string | null>(null);

  const toggle = useMutation({
    mutationFn: (next: boolean) =>
      profileApiService.updateProfile({ proactive_briefing_enabled: next }),
    onSuccess: (updated: Profile, next: boolean) => {
      queryClient.setQueryData(QUERY_KEYS.profile(userId), (old: Profile | undefined) => ({
        ...old,
        ...updated,
      }));
      setError(null);
      if (next) requestDailyBriefingNow();
    },
    onError: () => setError('Der Schalter konnte nicht gespeichert werden.'),
  });

  useAnnouncement(error ?? '', 'assertive');

  if (!userId) return null;

  return (
    <>
      <SettingsRow id="tagesbriefing.schalter">
        <Switch
          checked={enabled}
          onCheckedChange={(checked) => toggle.mutate(checked)}
          disabled={toggle.isPending || !profile}
          aria-label="Tagesbriefing im Chat einschalten"
        />
      </SettingsRow>

      {error && <p className="m-0 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
    </>
  );
}
