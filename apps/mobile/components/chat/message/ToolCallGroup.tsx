import { useAuiState } from '@assistant-ui/react-native';
import { selectToolRunState, toolRunView, type GroupablePart } from '@gruenerator/chat';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useShallow } from 'zustand/shallow';

import { useTheme } from '../../../hooks/useTheme';
import { BODY_FONT, chatType, spacing } from '../../../theme';
import { ShimmerText } from '../ShimmerText';

/**
 * Native twin of web's `ToolCallGroup`, rendered for the `group-tool` node of
 * `MessagePrimitive.GroupedParts`. Same decision (`toolRunView`), so both
 * platforms group alike:
 *   - streaming run of ≥2 cards → a shimmer collector header above the cards;
 *   - finished run of ≥4 → a collapsed summary row, expandable to the full
 *     transcript (nothing is discarded).
 * Single cards and short finished runs get no chrome at all.
 */
export function ToolCallGroup({
  indices,
  children,
}: {
  indices: readonly number[];
  children: ReactNode;
}) {
  const theme = useTheme();
  const [isExpanded, setIsExpanded] = useState(false);

  const { toolNamesKey, sameParentRun, isStreaming } = useAuiState(
    useShallow((s) =>
      selectToolRunState(
        // Boundary cast: `parentId` is our own run-stamp (threadMessageConversion).
        (s.message?.parts ?? []) as ReadonlyArray<GroupablePart>,
        indices,
        s.message?.status?.type === 'running'
      )
    )
  );

  const view = useMemo(
    () => toolRunView({ toolNamesKey, sameParentRun, isStreaming }),
    [toolNamesKey, sameParentRun, isStreaming]
  );

  if (view.mode === 'passthrough') return <>{children}</>;

  if (view.mode === 'live-header') {
    return (
      <>
        <View style={styles.groupHeader}>
          <ShimmerText
            mutedColor={theme.textSecondary}
            brightColor={theme.text}
            fontSize={chatType.chatBody.fontSize}
            style={styles.groupHeaderText}
          >
            {view.headerLabel}
          </ShimmerText>
        </View>
        {children}
      </>
    );
  }

  return (
    <>
      <Pressable
        onPress={() => setIsExpanded((prev) => !prev)}
        accessibilityRole="button"
        accessibilityState={{ expanded: isExpanded }}
        hitSlop={8}
        style={[styles.collapsedRow, { backgroundColor: theme.surface }]}
      >
        <Text style={[styles.collapsedSummary, { color: theme.text }]}>{view.summary}</Text>
        <Ionicons
          name={isExpanded ? 'chevron-up' : 'chevron-down'}
          size={14}
          color={theme.textSecondary}
        />
      </Pressable>
      {isExpanded && (
        <View style={[styles.collapsedBody, { borderLeftColor: theme.border }]}>{children}</View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  groupHeader: {
    paddingHorizontal: spacing.xxsmall,
    paddingVertical: spacing.xxsmall,
  },
  groupHeaderText: {
    ...chatType.chatBody,
    fontWeight: '600',
  },
  collapsedRow: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxsmall,
    marginVertical: spacing.xxsmall,
    paddingHorizontal: spacing.small,
    paddingVertical: spacing.xxsmall,
    borderRadius: 999,
  },
  collapsedSummary: {
    ...chatType.chatSecondary,
    fontFamily: BODY_FONT,
    fontWeight: '600',
  },
  // The rail web draws with border-l-2 on the expanded transcript.
  collapsedBody: {
    marginLeft: spacing.xsmall,
    paddingLeft: spacing.small,
    borderLeftWidth: 2,
  },
});
