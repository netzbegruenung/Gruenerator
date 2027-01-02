import { useFriends } from '@gruenerator/shared/hooks';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, useColorScheme, View } from 'react-native';

import { colors } from '../../theme';
import { route } from '../../types/routes';

import { FRIEND_IMAGES } from './friendImages';

/**
 * Groala looks in at the top right of Start, for both Friends: one tap to their
 * page. The dot says that either of them wrote, closed eyes that Groala's
 * messages are off.
 */
export function FriendsButton() {
  const router = useRouter();
  const dark = useColorScheme() === 'dark';
  const friends = useFriends().data ?? [];
  if (friends.length === 0) return null;

  const unread = friends.some((friend) => friend.unread && friend.proactive !== false);
  const asleep = friends.find(({ id }) => id === 'assistenz')?.proactive === false;
  const ring = { borderColor: dark ? colors.grey[950] : colors.white };

  return (
    <Pressable
      onPress={() => router.push(route('/(focused)/friends'))}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`Friends öffnen${unread ? ', neue Nachricht' : ''}`}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <View style={[styles.face, ring, { backgroundColor: dark ? '#35514D' : '#D6EBE8' }]}>
        <Image
          source={asleep ? FRIEND_IMAGES.assistenz.schlaeft : FRIEND_IMAGES.assistenz.ruhe}
          style={styles.groala}
          contentFit="contain"
          contentPosition="top"
          accessible={false}
        />
      </View>
      {unread && (
        <View
          style={[styles.dot, ring, { backgroundColor: colors.secondary[600] }]}
          testID="friends-dot"
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  face: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, overflow: 'hidden' },
  // Wider than the circle: only the face shows, the feet are cut off.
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
