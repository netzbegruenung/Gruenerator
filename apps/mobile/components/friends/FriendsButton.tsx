import { type FriendId } from '@gruenerator/contracts';
import { useFriends } from '@gruenerator/shared/hooks';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, useColorScheme, View } from 'react-native';

import { colors } from '../../theme';
import { route } from '../../types/routes';

import { FRIEND_IMAGES } from './friendImages';

/** Soli behind, Groala in front; the ground is each one's own colour. */
const FACES = [
  { id: 'social', light: '#F5EFC9', dark: '#5B5634', awake: FRIEND_IMAGES.social.ruhe },
  { id: 'assistenz', light: '#D6EBE8', dark: '#35514D', awake: FRIEND_IMAGES.assistenz.ruhe },
] as const satisfies { id: FriendId; light: string; dark: string; awake: number }[];

const ASLEEP: Record<FriendId, number> = {
  social: FRIEND_IMAGES.social.zu,
  assistenz: FRIEND_IMAGES.assistenz.schlaeft,
};

/**
 * Both Friends looking in at the top right of Start: one tap to their page. A
 * dot says that one of them wrote, closed eyes that its messages are off.
 */
export function FriendsButton() {
  const router = useRouter();
  const dark = useColorScheme() === 'dark';
  const byId = new Map(useFriends().data?.map((friend) => [friend.id, friend]));
  const faces = FACES.filter(({ id }) => byId.has(id));
  if (faces.length === 0) return null;

  const unread = faces.some(({ id }) => byId.get(id)?.unread && byId.get(id)?.proactive !== false);
  const ring = { borderColor: dark ? colors.grey[950] : colors.white };

  return (
    <Pressable
      onPress={() => router.push(route('/(focused)/friends'))}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`Friends öffnen${unread ? ', neue Nachricht' : ''}`}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      {faces.map(({ id, light, dark: night, awake }, i) => (
        <View
          key={id}
          style={[
            styles.face,
            ring,
            { backgroundColor: dark ? night : light },
            i > 0 && styles.overlap,
          ]}
        >
          <Image
            source={byId.get(id)?.proactive === false ? ASLEEP[id] : awake}
            style={id === 'social' ? styles.soli : styles.groala}
            contentFit="contain"
            contentPosition="top"
            accessible={false}
          />
        </View>
      ))}
      {unread && (
        <View
          style={[styles.dot, ring, { backgroundColor: colors.primary[500] }]}
          testID="friends-dot"
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: 'row', minHeight: 44, alignItems: 'center' },
  pressed: { opacity: 0.6 },
  face: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, overflow: 'hidden' },
  overlap: { marginLeft: -7 },
  // Wider than the circle: only the face shows, the feet are cut off.
  soli: { width: 32, height: 50, marginTop: 3 },
  groala: { width: 44, height: 54, marginTop: 1, marginLeft: -6 },
  dot: {
    position: 'absolute',
    top: 2,
    right: -1,
    width: 13,
    height: 13,
    borderRadius: 7,
    borderWidth: 2,
  },
});
