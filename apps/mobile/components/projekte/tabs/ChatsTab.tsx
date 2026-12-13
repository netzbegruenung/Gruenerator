import { StyleSheet, View } from 'react-native';

import { spacing } from '../../../theme';
import { ProjectChatList } from '../ProjectChatList';

/** Reiter „Chats“: die Chats des Projekts, gleich aufgeklappt. */
export function ChatsTab({ groupId }: { groupId: string }) {
  return (
    <View style={styles.padded}>
      <ProjectChatList groupId={groupId} defaultOpen />
    </View>
  );
}

const styles = StyleSheet.create({
  padded: { paddingHorizontal: spacing.medium, gap: 14 },
});
