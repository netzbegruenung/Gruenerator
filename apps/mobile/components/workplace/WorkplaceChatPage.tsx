import { type CreateAttachment } from '@assistant-ui/react-native';
import { useAuth } from '@gruenerator/shared/hooks';
import { useAuthStore } from '@gruenerator/shared/stores';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';

import { useDrawerStore } from '../../hooks/useDrawerStore';
import { useTabSwipe } from '../../hooks/useTabSwipe';
import { DEV_AUTH_BYPASS } from '../../services/devAuth';
import { usePendingAttachmentStore } from '../../stores/pendingAttachmentStore';
import { routeWithParams } from '../../types/routes';
import { mobileGreeting } from '../../utils/greeting';
import { BottomComposerBar } from '../common/BottomComposerBar';
import { WaveformIcon } from '../voice/WaveformIcon';

import { YieldingGreeting } from './YieldingGreeting';

/**
 * The Start tab's chat: the greeting in the middle and the composer docked at
 * the bottom, where the thread's composer sits — sending here and replying in
 * the thread happen in the same place.
 *
 * The composer starts a conversation rather than posting into one, so a picked
 * file is queued and the new thread's composer picks it up on mount, along with
 * the text typed so far, which waits there unsent.
 *
 * A right drag opens the thread drawer; the swipe claims rightward drags only.
 */
export function WorkplaceChatPage() {
  const router = useRouter();
  const { user, locale } = useAuth();
  const firstName = user?.display_name?.split(' ')[0] ?? null;
  const greeting = mobileGreeting(locale, firstName);

  const handleAttach = useCallback(
    (attachments: CreateAttachment[], draft: string) => {
      attachments.forEach(usePendingAttachmentStore.getState().add);
      router.push(
        routeWithParams('/(focused)/chat-conversation', {
          threadId: 'new',
          ...(draft.trim() && { initialComposerText: draft }),
        })
      );
    },
    [router]
  );

  const handleSend = useCallback(
    (text: string) => {
      router.push(
        routeWithParams('/(focused)/chat-conversation', {
          threadId: 'new',
          initialMessage: text,
        })
      );
    },
    [router]
  );

  // Instance admins only, like the API: audio leaves through Mistral's global
  // endpoint. The emulator's bypass user stands in for one.
  const canCall = useAuthStore((s) => s.user?.is_admin === true) || DEV_AUTH_BYPASS;
  // A call is a chat like any other: it opens a new one, already talking.
  const openCall = useCallback(
    () =>
      router.push(routeWithParams('/(focused)/chat-conversation', { threadId: 'new', voice: '1' })),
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
        <BottomComposerBar
          variant="adaptive"
          placeholder="Frage oder Aufgabe…"
          onSend={handleSend}
          showActionSheet
          onPlusMenuTop={setMenuTop}
          onAttach={handleAttach}
          {...(canCall && {
            accessoryBesideAction: true,
            accessory: {
              icon: WaveformIcon,
              onPress: openCall,
              accessibilityLabel: 'Sprachgespräch starten',
            },
          })}
        />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
});
