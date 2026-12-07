import { MessagePrimitive, useAui, useAuiState } from '@assistant-ui/react-native';
import { parseMentionTokens } from '@gruenerator/shared/utils';
import { Fragment, memo, useCallback, type ReactNode } from 'react';
import { View, Text, Pressable, StyleSheet, type AccessibilityActionEvent } from 'react-native';

import { useTheme } from '../../../hooks/useTheme';
import { spacing } from '../../../theme';
import { MessageAttachmentUI } from '../AttachmentUI';
import { useChatAccent } from '../chatAccent';

import { BranchPicker } from './BranchPicker';
import { MessageDaySeparator } from './MessageDaySeparator';
import { messageLayout } from './messageLayout';
import { useMayReplaceTurn } from './useMayReplaceTurn';

/** Durable mention tokens (@[Label](type:id)) render as chips; plain text passes through. */
function UserBubbleText({ text }: { text: string }) {
  const tokens = parseMentionTokens(text);
  if (tokens.length === 0) return <Text style={messageLayout.userBubbleText}>{text}</Text>;
  const runs: ReactNode[] = [];
  let cursor = 0;
  for (const token of tokens) {
    const start = token.index;
    if (start > cursor) runs.push(text.slice(cursor, start));
    runs.push(
      <Text key={`${start}-${token.id}`} style={styles.mentionChip}>
        {`@${token.label}`}
      </Text>
    );
    cursor = start + token.raw.length;
  }
  if (cursor < text.length) runs.push(text.slice(cursor));
  return <Text style={messageLayout.userBubbleText}>{runs}</Text>;
}

/** Module-level so the memoized primitive sees a stable children reference. */
const renderAttachment = () => <MessageAttachmentUI />;

const userPartComponents = { Text: UserBubbleText };

export const UserMessage = memo(function UserMessage() {
  const theme = useTheme();
  const accent = useChatAccent();
  const aui = useAui();
  const isEditing = useAuiState((s) => s.composer.isEditing);
  // A teammate's turn in a team chat is not ours to edit (server: `not_your_message`).
  const mayEdit = useMayReplaceTurn();

  // Long-press the bubble to edit — there is no pencil beside it any more. This
  // is what `ActionBarPrimitive.Edit` did (`useActionBarEdit` is two lines:
  // `aui.composer.beginEdit()`, disabled while already editing); inside a
  // message scope `aui.composer` is that message's edit composer, not the
  // thread's. Same gesture as the thread rows in the drawer, so "hold to act on
  // this thing" means one thing across the app.
  const handleLongPress = useCallback(() => {
    if (isEditing || !mayEdit) return;
    aui.composer.beginEdit();
  }, [aui, isEditing, mayEdit]);

  return (
    <Fragment>
      <MessageDaySeparator />
      <MessagePrimitive.Root style={[messageLayout.row, messageLayout.userRow]}>
        <Pressable
          onLongPress={handleLongPress}
          delayLongPress={350}
          testID="chat-message-edit"
          // No accessibilityLabel here: it replaced the bubble's text, so VoiceOver read
          // "Nachricht bearbeiten" instead of what the person wrote (#6271). Editing is a
          // custom action on the bubble, next to its text.
          {...(mayEdit && {
            accessibilityActions: [{ name: 'edit', label: 'Nachricht bearbeiten' }],
            onAccessibilityAction: (e: AccessibilityActionEvent) => {
              if (e.nativeEvent.actionName === 'edit') handleLongPress();
            },
          })}
          style={({ pressed }) => [
            messageLayout.userBubble,
            accent && { backgroundColor: accent },
            pressed && styles.bubblePressed,
          ]}
        >
          <MessagePrimitive.Attachments>{renderAttachment}</MessagePrimitive.Attachments>
          <MessagePrimitive.Parts components={userPartComponents} />
        </Pressable>
        <View style={styles.actionBar}>
          <BranchPicker theme={theme} />
        </View>
      </MessagePrimitive.Root>
    </Fragment>
  );
});

const styles = StyleSheet.create({
  // The only feedback that the bubble is now something you can hold.
  bubblePressed: {
    opacity: 0.85,
  },
  mentionChip: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderRadius: 4,
    fontWeight: '600',
  },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: spacing.xxsmall,
    // Same optical pull-in as the assistant row, mirrored to the right edge.
    marginRight: -7,
  },
});
