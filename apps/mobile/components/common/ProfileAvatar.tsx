import {
  getRobotAvatarUrl,
  getUserAvatarApiPath,
  shouldShowRobotAvatar,
  validateRobotId,
} from '@gruenerator/shared/avatar';
import { personInitials } from '@gruenerator/shared/groups';
import { useAuthStore } from '@gruenerator/shared/stores';
import { Image } from 'expo-image';
import { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';

import { resolveChatUrl } from '../../services/chatApiUrl';
import { colors, BODY_FONT } from '../../theme';

interface ProfileAvatarProps {
  userId?: string | null;
  displayName?: string | null;
  email?: string;
  size?: 'small' | 'medium' | 'large' | number;
  tone?: { soft: string; accent: string };
}

const SIZE_MAP = { small: 32, medium: 40, large: 80 };

export function ProfileAvatar({
  userId,
  displayName,
  email,
  size = 'medium',
  tone,
}: ProfileAvatarProps) {
  const own = useAuthStore((s) => (userId && s.user?.id === userId ? s.user : null));
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const [failedFriend, setFailedFriend] = useState<string | null>(null);
  const dimension = typeof size === 'number' ? size : SIZE_MAP[size];
  const circle = { width: dimension, height: dimension, borderRadius: dimension / 2 };
  // Only an explicit null confirms there's no upload. Other users and older
  // cached profiles rely on the endpoint's redirect to the selected friend.
  const photo =
    userId && own?.avatar_image !== null
      ? resolveChatUrl(getUserAvatarApiPath(userId, own?.avatar_image))
      : null;
  const friend = shouldShowRobotAvatar(own?.avatar_robot_id)
    ? getRobotAvatarUrl(validateRobotId(own?.avatar_robot_id))
    : null;
  const uri = photo && photo !== failedPhoto ? photo : friend !== failedFriend ? friend : null;
  const name = displayName || email;

  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={circle}
        contentFit="cover"
        cachePolicy={uri === photo && !own?.avatar_image ? 'none' : 'memory-disk'}
        transition={150}
        recyclingKey={uri}
        onError={() => (uri === photo ? setFailedPhoto(uri) : setFailedFriend(uri))}
        accessibilityLabel={name ? `Profilbild von ${name}` : 'Profilbild'}
      />
    );
  }

  return (
    <View
      style={[
        styles.initialsContainer,
        circle,
        { backgroundColor: tone?.soft ?? colors.primary[100] },
      ]}
    >
      <Text
        style={[
          styles.initialsText,
          { fontSize: dimension * 0.36, color: tone?.accent ?? colors.primary[700] },
        ]}
      >
        {personInitials(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  initialsContainer: { alignItems: 'center', justifyContent: 'center' },
  initialsText: { fontFamily: BODY_FONT, fontWeight: '600' },
});

export default ProfileAvatar;
