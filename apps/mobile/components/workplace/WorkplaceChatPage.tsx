import { useAuth } from '@gruenerator/shared/hooks';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';

import { useDrawerStore } from '../../hooks/useDrawerStore';
import { useTabSwipe } from '../../hooks/useTabSwipe';
import { routeWithParams } from '../../types/routes';
import { mobileGreeting } from '../../utils/greeting';
import { StartComposer, type ChatStart } from '../common/StartComposer';

import { YieldingGreeting } from './YieldingGreeting';

/**
 * The Start tab's chat: the greeting in the middle and the composer docked at
 * the bottom, where the thread's composer sits — sending here and replying in
 * the thread happen in the same place.
 *
 * A right drag opens the thread drawer; the swipe claims rightward drags only.
 */
export function WorkplaceChatPage() {
  const router = useRouter();
  const { user, locale } = useAuth();
  const firstName = user?.display_name?.split(' ')[0] ?? null;
  const greeting = mobileGreeting(locale, firstName);

  const start = useCallback(
    ({ text, draft, voice }: ChatStart) => {
      router.push(
        routeWithParams('/(focused)/chat-conversation', {
          threadId: 'new',
          ...(text && { initialMessage: text }),
          ...(draft?.trim() && { initialComposerText: draft }),
          ...(voice && { voice: '1' }),
        })
      );
    },
    [router]
  );

  const [menuTop, setMenuTop] = useState<number | null>(null);

  const openDrawer = useDrawerStore((s) => s.openDrawer);
  const swipe = useTabSwipe({ onSwipeRight: openDrawer });

  return (
    <GestureDetector gesture={swipe}>
      <View style={styles.flex}>
        {/* Tapping beside the composer closes the keyboard, which folds it up. */}
        <Pressable style={styles.flex} onPress={() => Keyboard.dismiss()} accessible={false}>
          <YieldingGreeting title={greeting} cardTop={menuTop} />
        </Pressable>
        <StartComposer onStart={start} onPlusMenuTop={setMenuTop} />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
});
