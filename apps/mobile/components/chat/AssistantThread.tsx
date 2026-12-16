import { ThreadPrimitive, AuiIf } from '@assistant-ui/react-native';
import { useAuth } from '@gruenerator/shared/hooks';
import { memo, type ReactNode, useMemo, useRef } from 'react';
import { View, Text, type TextInput, StyleSheet, type TextInputInstance } from 'react-native';
import {
  KeyboardAvoidingView,
  useReanimatedKeyboardAnimation,
} from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useContentColumn } from '../../hooks/useLayout';
import { useTheme } from '../../hooks/useTheme';
import { spacing, BODY_FONT, chatType, typeScale, HEADING_FONT_BOLD } from '../../theme';
import {
  COMPOSER_BOTTOM_INSET,
  COMPOSER_BOTTOM_INSET_RAISED,
  SCREEN_EDGE,
} from '../../theme/layout';
import { mobileGreeting } from '../../utils/greeting';
import { Composer, useComposerEdge, type ComposerAccessory } from '../common/Composer';

import { ChatAccentProvider } from './chatAccent';
import { CompactionIndicator } from './CompactionIndicator';
import { MessageActionsProvider } from './message/messageActionsContext';
import { MessageBubble } from './MessageBubble';

import type { Theme } from '../../theme/colors';

/**
 * Agent identity for the empty state. When omitted, the generic "Neue
 * Unterhaltung" + chatSuggestions screen is shown (main chat). When provided
 * (docs sidebar), the active agent's icon/title/description + opening questions
 * are surfaced — mirroring web's WelcomeScreen for `gruenerator-docs-editor`.
 */
export interface ThreadWelcome {
  title: string;
  subtitle?: string;
  suggestions: readonly string[];
}

interface Props {
  theme?: Theme;
  welcome?: ThreadWelcome;
  /**
   * Distance from the top of the screen to the top of this thread — the height of
   * any chrome above it (header, tabs, filter bar). KeyboardAvoidingView measures
   * its frame relative to its parent, not the screen, so when the thread is nested
   * below extra chrome (e.g. the notebook chat tab) this offset is needed to keep
   * the keyboard from overlapping the composer. 0 for the full-screen main chat.
   */
  keyboardVerticalOffset?: number;
  /** Optional composer toolbar button (e.g. the notebook chat's filter/mode sheet). */
  composerAccessory?: ComposerAccessory;
  /** Make the thread + composer backgrounds transparent so a screen-level
   *  background (e.g. the notebook gradient) shows through for full immersion. */
  transparent?: boolean;
  /** No "+" sheet and no `@`-mentions — a notebook conversation asks its
   *  sources, it has no tools or attachments to pick (web's notebook composer
   *  hides them too). */
  bareComposer?: boolean;
  /** Shown right above the composer, inside the keyboard-avoiding frame — so
   *  it rides up with the keyboard and needs no `keyboardVerticalOffset` (the
   *  notebook chat's active filters). */
  composerHeader?: ReactNode;
  /** The thread's accent — send button, cursor and the user's bubble; the app
   *  green by default. */
  composerAccent?: string;
  /** The composer's accessory sits beside Send rather than on the left. */
  composerAccessoryBesideAction?: boolean;
  /** Laid over the message list, exactly its size (the voice call's blob). */
  listOverlay?: ReactNode;
  /** Takes the composer's place (the voice call's bar). */
  dock?: ReactNode;
  /** Extra room below the last message, for what `listOverlay` docks there. */
  listBottomInset?: number;
  /** Keep the newest message in view as rows arrive (a call's transcript). */
  followLatest?: boolean;
  /** An assistant message that opens the thread and stays above it, in place of the
   *  empty-state greeting (the site creator's „Erzähl mir …"). */
  openingMessage?: string;
  /** The composer's placeholder; the composer's own by default. */
  placeholder?: string;
  /** A quiet line under the composer. */
  composerHint?: string;
  /** The composer's „+" only attaches a file (see `Composer.attachOnly`). */
  attachOnly?: boolean;
  /** Answers show their action bar (copy, read aloud, …); on by default. */
  messageActions?: boolean;
}

const EmptyState = memo(function EmptyState({
  theme,
  welcome,
}: {
  theme: Theme;
  welcome?: ThreadWelcome;
}) {
  const { user, locale } = useAuth();
  const firstName = user?.display_name?.split(' ')[0] ?? null;

  // The same greeting the Chat tab opens with, set the same way — centred block,
  // left-aligned text, no icon plate. An empty thread and the tab are the same
  // moment; they used to look like two different products, which is why this
  // has to move whenever the tab does.
  const greeting = welcome?.title ?? mobileGreeting(locale ?? 'de-DE', firstName);
  // Only an agent brings a second line, and that line is its description. The
  // generic "wie kann ich dir helfen?" is gone: the composer sits right below
  // and asks it already.
  const subtitle = welcome?.subtitle ?? null;

  return <ThreadWelcomeBlock theme={theme} title={greeting} subtitle={subtitle} />;
});

/**
 * The empty thread's centred greeting. Exported for chat-shaped surfaces with
 * their own message state (the sharepic creator), so an empty conversation
 * opens the same way everywhere.
 */
export function ThreadWelcomeBlock({
  theme,
  title,
  subtitle,
}: {
  theme: Theme;
  title: string;
  subtitle: string | null;
}) {
  return (
    <View style={styles.emptyContainer} pointerEvents="none">
      <View>
        <Text style={[styles.emptyTitle, { color: theme.text }]}>{title}</Text>
        {subtitle ? (
          // An agent's description — explanatory prose, which at the title's
          // 28/bold shouted over the question it is meant to support.
          <Text style={[styles.emptyDescription, { color: theme.textSecondary }]}>{subtitle}</Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * Bottom padding of the composer dock, animated with the keyboard.
 *
 * The padding is animated rather than switched, because it is two different
 * numbers and the change has to happen *with* the keyboard. Stepping it on
 * `keyboardDidShow` would drop the composer 22dp in one frame, halfway through
 * the keyboard's own animation. See COMPOSER_BOTTOM_INSET for the two numbers.
 */
export function useComposerDockPadding() {
  const insets = useSafeAreaInsets();
  // Both ends computed here, on the JS thread, and only the interpolation runs
  // in the worklet. `typeScale` is an ordinary function from another module, so
  // calling it inside `useAnimatedStyle` makes it a remote call from the UI
  // runtime — which throws once per frame ("Tried to synchronously call a Remote
  // Function") and leaves the padding unset. Worklets may capture numbers; they
  // may not reach back for them.
  const restingPad = insets.bottom + typeScale(COMPOSER_BOTTOM_INSET);
  const raisedPad = typeScale(COMPOSER_BOTTOM_INSET_RAISED);

  // `progress` runs 0 → 1 with the keyboard, on the UI thread, so the padding
  // interpolates between the two resting values instead of jumping between them.
  const keyboard = useReanimatedKeyboardAnimation();
  return useAnimatedStyle(() => ({
    paddingBottom: restingPad + (raisedPad - restingPad) * keyboard.progress.value,
  }));
}

const messagesPadding = { paddingTop: spacing.small };

/** The opening message, set like an assistant answer: plain text, no bubble. */
function OpeningMessage({ text, theme }: { text: string; theme: Theme }) {
  return (
    <View style={styles.opening} accessibilityLabel={`KI-generierte Antwort: ${text}`}>
      <Text style={[styles.openingText, { color: theme.text }]}>{text}</Text>
    </View>
  );
}

/** Viewports kept rendered around the visible one (FlatList default: 21). A chat
 *  row with markdown is expensive to mount, and 21 meant ten screens of history
 *  above the newest message on open. */
const LIST_WINDOW_SIZE = 9;

/**
 * Module-level so the memoized row sees a stable reference — the primitive
 * re-renders every row when this identity changes. `MessageBubble` picks its own
 * shape from message state, so the row needs nothing passed in.
 */
const renderMessage = () => <MessageBubble />;

export const AssistantThread = memo(function AssistantThread({
  theme: themeProp,
  welcome,
  keyboardVerticalOffset = 0,
  composerAccessory,
  transparent,
  bareComposer = false,
  composerHeader,
  composerAccent,
  composerAccessoryBesideAction,
  listOverlay,
  dock,
  listBottomInset = 0,
  followLatest = false,
  openingMessage,
  placeholder,
  composerHint,
  attachOnly = false,
  messageActions = true,
}: Props) {
  const resolvedTheme = useTheme();
  const theme: Theme = themeProp ?? resolvedTheme;
  const composerInputRef = useRef<TextInputInstance>(null);
  const composerPadding = useComposerDockPadding();

  // The list and the composer under it sit in the same reading column, so a
  // bubble and the field it was typed in keep one shared edge. Uncapped, a
  // bubble reached 836dp on an iPad — about 145 characters a line.
  //
  // Memoized because `ThreadPrimitive.MessagesFlatList` re-renders every row when this
  // identity changes; it used to be a module constant for exactly that reason,
  // and now has to depend on the window instead.
  const column = useContentColumn('reading');
  const messagesContentStyle = useMemo(
    () => [column, messagesPadding, listBottomInset > 0 && { paddingBottom: listBottomInset }],
    [column, listBottomInset]
  );
  const composerEdge = useComposerEdge();

  return (
    <ChatAccentProvider value={composerAccent ?? null}>
      <MessageActionsProvider value={messageActions}>
        <KeyboardAvoidingView
          behavior="padding"
          keyboardVerticalOffset={keyboardVerticalOffset}
          style={styles.container}
        >
          <ThreadPrimitive.Root
            style={[
              styles.container,
              { backgroundColor: transparent ? 'transparent' : theme.background },
            ]}
          >
            {openingMessage ? null : (
              <AuiIf condition={(s) => s.thread.isEmpty}>
                <EmptyState theme={theme} welcome={welcome} />
              </AuiIf>
            )}
            {/* Above the list rather than inside it, like web: the summary covers
            the whole thread, not one message. */}
            <CompactionIndicator theme={theme} />
            {/* Scrolling is assistant-ui's: a thread opens at its newest message and
            a sent question scrolls into view once, then the stream does not drag
            the list along (autoScroll off), so the answer can be read from its
            start. Our own top anchor (useTurnAnchor) lost its place whenever rows
            re-measured after a run and left the list scrolled into empty space. */}
            <View style={styles.container}>
              <ThreadPrimitive.MessagesFlatList
                windowSize={LIST_WINDOW_SIZE}
                autoScroll={followLatest}
                contentContainerStyle={messagesContentStyle}
                keyboardDismissMode="interactive"
                {...(openingMessage && {
                  ListHeaderComponent: <OpeningMessage text={openingMessage} theme={theme} />,
                })}
              >
                {renderMessage}
              </ThreadPrimitive.MessagesFlatList>
              {listOverlay}
            </View>
            <Animated.View style={composerPadding}>
              {composerHeader ? <View style={column}>{composerHeader}</View> : null}
              {dock ?? (
                <Composer
                  binding="runtime"
                  variant="bar"
                  showActionSheet={!bareComposer && !attachOnly}
                  attachOnly={attachOnly}
                  {...(placeholder && { placeholder })}
                  showMentions={!bareComposer}
                  theme={theme}
                  style={[
                    composerEdge,
                    { backgroundColor: transparent ? 'transparent' : theme.background },
                  ]}
                  testIDPrefix="chat-composer"
                  inputRef={composerInputRef}
                  accessory={composerAccessory}
                  accessoryBesideAction={composerAccessoryBesideAction}
                  accentColor={composerAccent}
                />
              )}
              {composerHint && !dock ? (
                <Text style={[styles.composerHint, column, { color: theme.textSecondary }]}>
                  {composerHint}
                </Text>
              ) : null}
            </Animated.View>
          </ThreadPrimitive.Root>
        </KeyboardAvoidingView>
      </MessageActionsProvider>
    </ChatAccentProvider>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  opening: {
    paddingHorizontal: SCREEN_EDGE,
    paddingBottom: spacing.medium,
  },
  openingText: {
    ...chatType.chatBody,
  },
  composerHint: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
    paddingHorizontal: SCREEN_EDGE,
    paddingTop: spacing.xxsmall,
  },
  // `alignItems: center` centres the BLOCK; the text inside keeps its left
  // edge. Same treatment as the Chat tab's hero — see the note there.
  emptyContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SCREEN_EDGE,
  },
  emptyTitle: {
    fontFamily: HEADING_FONT_BOLD,
    fontSize: 28,
  },
  emptyDescription: {
    fontFamily: BODY_FONT,
    fontSize: 15,
    lineHeight: 21,
    marginTop: spacing.xsmall,
  },
});
