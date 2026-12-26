/**
 * „Konto": Profilbild, Grüner Login (Ansicht), Papierkorb und Konto löschen.
 *
 * Name, Benutzername und E-Mail sind schreibgeschützte Spiegel des Grünen
 * Logins; das Löschen sitzt am Ende, getrennt von allem, was man versehentlich
 * anklickt.
 */
import { Button } from '@gruenerator/ui';
import { type QueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';

import { AccountIdentityRow, DeleteAccountSection } from '../components/AccountSection';
import SettingsRow from '../components/SettingsRow';
import SettingsSection from '../components/SettingsSection';
import { useSettingsDialogStore } from '../settingsDialogStore';

import ProfilePictureSection from './ProfilePictureSection';

import { IS_GRUENERATOR } from '@/config/product';
import { QUERY_KEYS } from '@/features/profile/hooks/useProfileData';
import { profileApiService } from '@/features/profile/services/profileApiService';
import { useOptimizedAuth } from '@/hooks/useAuth';
import { useAuthStore } from '@/stores/authStore';

// Die Kontozeile ganz oben liest das Profil — vorwärmen, damit sie beim Öffnen
// schon steht statt kurz zu pulsieren.
export const prefetch = (queryClient: QueryClient) => {
  const userId = useAuthStore.getState().user?.id;
  if (!userId) return;
  void queryClient.prefetchQuery({
    queryKey: QUERY_KEYS.profile(userId),
    queryFn: profileApiService.getProfile,
    staleTime: 15 * 60 * 1000,
  });
};

const AccountTab = () => {
  const authUser = useAuthStore((s) => s.user);
  const { user: optimizedUser } = useOptimizedAuth();
  // Dieselbe Bedingung wie in AccountIdentityRow: ohne Nutzer keine leere Gruppe.
  const hasUser = Boolean(optimizedUser || authUser);

  return (
    <div className="flex flex-col gap-8">
      {/* The picture is a Friend or an own upload; only the Grünerator has Friends. */}
      {hasUser && IS_GRUENERATOR && (
        <SettingsSection title="Profil">
          <ProfilePictureSection />
        </SettingsSection>
      )}

      {hasUser && (
        <SettingsSection title={IS_GRUENERATOR ? 'Grüner Login' : 'Anmeldung'}>
          <AccountIdentityRow />
        </SettingsSection>
      )}

      <SettingsSection title="Inhalte">
        <SettingsRow id="allgemein.papierkorb">
          <Button
            asChild
            variant="outline"
            onClick={() => useSettingsDialogStore.getState().close()}
          >
            <Link to="/papierkorb">
              <Trash2 aria-hidden="true" className="mr-xs h-4 w-4" />
              Öffnen
            </Link>
          </Button>
        </SettingsRow>
      </SettingsSection>

      <DeleteAccountSection />
    </div>
  );
};

export default AccountTab;
