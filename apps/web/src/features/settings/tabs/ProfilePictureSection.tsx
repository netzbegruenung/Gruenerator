/**
 * „Profilbild" unter Konto: der Friend oder ein eigenes Bild.
 *
 * Der Friend selbst wird weiter im Reiter „Friends" gewählt; hier entscheidet
 * sich nur, was andere als Bild sehen. Gespeichert wird das eigene Bild in
 * `profiles.avatar_image`, angezeigt überall über die feste URL je Person.
 */
import { Button, toast } from '@gruenerator/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ChangeEvent, useRef } from 'react';

import SettingsRow from '../components/SettingsRow';

import { RobotAvatar } from '@/components/common/RobotAvatar';
import { QUERY_KEYS, useProfile } from '@/features/profile/hooks/useProfileData';
import { profileApiService, type Profile } from '@/features/profile/services/profileApiService';
import { useAuthStore } from '@/stores/authStore';

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';

const ProfilePictureSection = () => {
  const userId = useAuthStore((s) => s.user?.id);
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const { data } = useProfile(userId);
  const profile = data as Profile | undefined;
  const avatarImage = profile?.avatar_image ?? null;

  const setAvatarImage = (value: string | null) => {
    if (!userId) return;
    queryClient.setQueryData<Profile>(QUERY_KEYS.profile(userId), (old) =>
      old ? { ...old, avatar_image: value } : old
    );
  };

  const uploadMutation = useMutation({
    mutationFn: (file: File) => profileApiService.uploadAvatarImage(file),
    onSuccess: (filename) => {
      setAvatarImage(filename);
      toast.success('Profilbild gespeichert.');
    },
    onError: () => toast.error('Das Bild konnte nicht gespeichert werden.'),
  });

  const removeMutation = useMutation({
    mutationFn: () => profileApiService.removeAvatarImage(),
    onSuccess: () => {
      setAvatarImage(null);
      toast.success('Dein Friend ist wieder dein Profilbild.');
    },
    onError: () => toast.error('Das Profilbild konnte nicht entfernt werden.'),
  });

  const busy = uploadMutation.isPending || removeMutation.isPending;

  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_BYTES) {
      toast.error('Das Bild ist größer als 5 MB.');
      return;
    }
    uploadMutation.mutate(file);
  };

  if (!userId) return null;

  return (
    <SettingsRow id="konto.profilbild">
      <div className="flex flex-wrap items-center gap-sm">
        <RobotAvatar
          robotId={profile?.avatar_robot_id ?? 1}
          userId={profile ? userId : null}
          imageVersion={avatarImage}
          displayName={profile?.display_name ?? null}
          sizePx={40}
          className="size-10"
          alt={avatarImage ? 'Dein Profilbild' : 'Dein Profilbild: dein Friend'}
        />
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={onFile}
        />
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          {avatarImage ? 'Bild ersetzen' : 'Eigenes Bild hochladen'}
        </Button>
        {avatarImage && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => removeMutation.mutate()}>
            Friend verwenden
          </Button>
        )}
      </div>
    </SettingsRow>
  );
};

export default ProfilePictureSection;
