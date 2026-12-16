import { useAui } from '@assistant-ui/react-native';
import {
  SITE_CREATE_OPENING,
  type SiteCreatedEventDetail,
  type SiteSketchEventDetail,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useAuth } from '@gruenerator/shared/hooks';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewInstance,
} from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../../../hooks/useTheme';
import { BODY_FONT, colors, HEADING_FONT_BOLD, spacing } from '../../../theme';
import { SCREEN_EDGE } from '../../../theme/layout';
import { AssistantThread } from '../../chat/AssistantThread';
import { ChatBackdrop } from '../../chat/ChatBackdrop';

import { CreatePreviewWebView } from './CreatePreviewWebView';
import { applySketch, EMPTY_CREATOR_STATE, showsYesNo, type CreatorState } from './creatorState';
import { SITE_CREATOR_AGENT_ID, SiteCreatorChatProvider } from './SiteCreatorChatProvider';
import { SiteCreatorContext, type SiteCreatorContextValue } from './siteCreatorContext';

import type { Theme } from '../../../theme/colors';

/** Share of the screen the phone takes while the keyboard is down. */
const PREVIEW_SHARE = 0.4;
/** The strip the phone shrinks to while typing; a tap brings it back. */
const PREVIEW_STRIP = 56;

const PIXEL_FONT = Platform.select({ ios: 'Menlo', default: 'monospace' });
const PIXEL_EDGE = colors.primary[900];

type ThreadState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; threadId: string }
  | { status: 'error' };

/**
 * The site creator (`/sites/erstellen`) in the app: the web creator's chat, natively, with its
 * phone drawn by the web page beside it. First a greeting and one pixel button; after it the
 * thread is created and the conversation starts with the creator's opening message.
 */
export function SiteCreateScreen() {
  const theme = useTheme();
  const { user } = useAuth();
  const firstName = user?.display_name?.trim().split(/\s+/)[0] ?? null;
  const [thread, setThread] = useState<ThreadState>({ status: 'idle' });
  const router = useRouter();
  // Absolute children measure from the outer edge, not from the safe-area padding.
  const insets = useSafeAreaInsets();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(focused)/sites'));

  const start = () => {
    setThread({ status: 'loading' });
    void getContractsClient()
      .threads.create({
        body: { agentId: SITE_CREATOR_AGENT_ID, title: 'Neue Website', threadType: 'chat' },
      })
      .then((result) => {
        setThread(
          result.status === 201
            ? { status: 'ready', threadId: result.body.id }
            : { status: 'error' }
        );
      })
      .catch(() => setThread({ status: 'error' }));
  };

  return (
    // No header bar: the phone and the chat take the whole screen, a floating „Schließen"
    // sits top right over the phone's margin.
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ChatBackdrop />
      {thread.status === 'ready' ? (
        <SiteCreatorChatProvider threadId={thread.threadId}>
          <CreatorConversation firstName={firstName} theme={theme} />
        </SiteCreatorChatProvider>
      ) : (
        <CreateStart
          firstName={firstName}
          theme={theme}
          busy={thread.status === 'loading'}
          failed={thread.status === 'error'}
          onStart={start}
        />
      )}
      <Pressable
        onPress={close}
        accessibilityRole="button"
        accessibilityLabel="Schließen"
        hitSlop={8}
        style={({ pressed }) => [
          styles.close,
          {
            top: insets.top + spacing.small,
            backgroundColor: theme.surface,
            borderColor: theme.border,
          },
          pressed && styles.pressed,
        ]}
      >
        <Ionicons name="close" size={22} color={theme.text} />
      </Pressable>
    </SafeAreaView>
  );
}

function CreateStart({
  firstName,
  theme,
  busy,
  failed,
  onStart,
}: {
  firstName: string | null;
  theme: Theme;
  busy: boolean;
  failed: boolean;
  onStart: () => void;
}) {
  return (
    <View style={styles.start}>
      <Text style={[styles.startTitle, { color: theme.text }]} accessibilityRole="header">
        {firstName ? `Bauen wir deine Website, ${firstName}.` : 'Bauen wir deine Website.'}
      </Text>
      <Text style={[styles.startLead, { color: theme.textSecondary }]}>
        Aus ein paar Sätzen über dich entsteht deine Website. Danach kannst du alles im Editor
        ändern.
      </Text>
      <View style={styles.pixelWrap}>
        <View style={styles.pixelShadow} />
        <Pressable
          onPress={onStart}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Starten"
          accessibilityState={{ busy }}
          style={({ pressed }) => [styles.pixelButton, pressed && styles.pixelPressed]}
        >
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.pixelLabel}>▶ STARTEN</Text>
          )}
        </Pressable>
      </View>
      {failed ? (
        <Text
          style={[styles.startError, { color: colors.semantic.error }]}
          accessibilityRole="alert"
        >
          Der Chat konnte nicht gestartet werden. Bitte versuche es noch einmal.
        </Text>
      ) : null}
    </View>
  );
}

function CreatorConversation({ firstName, theme }: { firstName: string | null; theme: Theme }) {
  const router = useRouter();
  const { height } = useWindowDimensions();
  const keyboardOpen = useKeyboardState((s) => s.isVisible);
  const [state, setState] = useState<CreatorState>(EMPTY_CREATOR_STATE);
  // The thread's keyboard avoidance measures from its own top, which here sits below the
  // header and the phone: without this the composer stays behind the keyboard.
  const chatRef = useRef<ViewInstance>(null);
  const [chatTop, setChatTop] = useState(0);
  const measureChat = () =>
    chatRef.current?.measureInWindow((_x: number, y: number) => setChatTop(Math.round(y)));

  const creator = useMemo<SiteCreatorContextValue>(
    () => ({
      onSketch: (toolCallId: string, detail: SiteSketchEventDetail) =>
        setState((prev) => applySketch(prev, toolCallId, detail)),
      onCreated: (detail: SiteCreatedEventDetail) =>
        setState((prev) => ({ ...prev, created: detail })),
    }),
    []
  );

  const openEditor = (adresse: string) =>
    router.replace({
      pathname: '/(fullscreen)/web-viewer',
      params: { path: `/sites/${encodeURIComponent(adresse)}`, title: 'Website' },
    });

  return (
    <SiteCreatorContext.Provider value={creator}>
      <View style={styles.conversation}>
        <View style={{ height: keyboardOpen ? PREVIEW_STRIP : Math.round(height * PREVIEW_SHARE) }}>
          <CreatePreviewWebView state={state} firstName={firstName} style={styles.preview} />
          {keyboardOpen ? (
            // While typing the phone is a strip; tapping it closes the keyboard and the phone
            // grows back.
            <Pressable
              onPress={() => Keyboard.dismiss()}
              accessibilityRole="button"
              accessibilityLabel="Vorschau öffnen"
              style={StyleSheet.absoluteFill}
            />
          ) : null}
        </View>
        {state.created ? (
          <Pressable
            onPress={() => state.created && openEditor(state.created.adresse)}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.editorButton,
              { backgroundColor: colors.primary[600] },
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.editorLabel}>Im Editor öffnen</Text>
          </Pressable>
        ) : null}
        <View ref={chatRef} style={styles.chat} onLayout={measureChat}>
          <AssistantThread
            theme={theme}
            transparent
            keyboardVerticalOffset={chatTop}
            openingMessage={SITE_CREATE_OPENING.text}
            placeholder={SITE_CREATE_OPENING.example}
            composerHint={SITE_CREATE_OPENING.hint}
            attachOnly
            messageActions={false}
            followLatest
            {...(showsYesNo(state) && { composerHeader: <YesNo theme={theme} /> })}
          />
        </View>
      </View>
    </SiteCreatorContext.Provider>
  );
}

/**
 * Ja and Nein for the question the phone shows. A tap while the model is still writing is
 * dropped, like the web creator's `AnswerFromPhone`: it would land in the middle of a turn.
 */
export function YesNo({ theme }: { theme: Theme }) {
  const aui = useAui();
  const answer = (text: string) => {
    if (aui.thread().getState().isRunning) return;
    aui.thread().append(text);
  };
  return (
    <View style={styles.yesNo}>
      {['Ja', 'Nein'].map((text) => (
        <Pressable
          key={text}
          onPress={() => answer(text)}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.choice,
            { borderColor: theme.border, backgroundColor: theme.surface },
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.choiceLabel, { color: theme.text }]}>{text}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  close: {
    position: 'absolute',
    right: SCREEN_EDGE,
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  start: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: SCREEN_EDGE,
    gap: spacing.medium,
  },
  startTitle: {
    fontFamily: HEADING_FONT_BOLD,
    fontSize: 32,
    lineHeight: 38,
  },
  startLead: {
    fontFamily: BODY_FONT,
    fontSize: 16,
    lineHeight: 23,
  },
  pixelWrap: {
    alignSelf: 'flex-start',
    marginTop: spacing.small,
  },
  // The stepped shadow of the web's pixel button: one hard block, offset by one "pixel".
  pixelShadow: {
    position: 'absolute',
    top: 4,
    left: 4,
    right: -4,
    bottom: -4,
    backgroundColor: PIXEL_EDGE,
  },
  pixelButton: {
    minWidth: 168,
    minHeight: 52,
    paddingHorizontal: 28,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary[600],
    borderWidth: 4,
    borderColor: PIXEL_EDGE,
  },
  pixelPressed: {
    transform: [{ translateX: 4 }, { translateY: 4 }],
  },
  pixelLabel: {
    fontFamily: PIXEL_FONT,
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 2.5,
    color: '#fff',
  },
  startError: {
    fontFamily: BODY_FONT,
    fontSize: 15,
  },
  conversation: { flex: 1 },
  preview: { flex: 1 },
  editorButton: {
    alignSelf: 'center',
    marginTop: spacing.small,
    paddingHorizontal: spacing.large,
    paddingVertical: spacing.small,
    borderRadius: 999,
  },
  editorLabel: {
    fontFamily: BODY_FONT,
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
  },
  chat: { flex: 1 },
  yesNo: {
    flexDirection: 'row',
    gap: spacing.small,
    paddingHorizontal: SCREEN_EDGE,
    paddingBottom: spacing.xsmall,
  },
  choice: {
    minWidth: 72,
    minHeight: 44,
    paddingHorizontal: spacing.medium,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 999,
  },
  choiceLabel: {
    fontFamily: BODY_FONT,
    fontSize: 16,
    fontWeight: '600',
  },
  pressed: { opacity: 0.7 },
});
