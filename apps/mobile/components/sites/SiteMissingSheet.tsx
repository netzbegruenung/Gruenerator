import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT, HEADING_FONT_BOLD, colors, spacing } from '../../theme';
import { Button } from '../common/Button';
import { ListGroup } from '../common/ListRow';

/**
 * What the server refused to publish without, as its own step: a title with „Schließen“, one row
 * per sentence with a warning mark, and the way to fix it. The sentences come from the server
 * (`checkSitePublish`) as they are.
 */
export function SiteMissingSheet({
  messages,
  lead = 'Bevor die Website online geht, fehlt:',
  onClose,
  onFix,
}: {
  messages: readonly string[];
  /** The sentence above the list; an article says „der Artikel“. */
  lead?: string;
  onClose: () => void;
  onFix: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.root}>
      <View style={styles.bar}>
        <View style={styles.side} />
        <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">
          Noch nicht bereit
        </Text>
        <Pressable
          onPress={onClose}
          hitSlop={8}
          accessibilityRole="button"
          style={[styles.side, styles.close]}
        >
          <Text style={styles.closeText}>Schließen</Text>
        </Pressable>
      </View>
      <Text style={[styles.lead, { color: theme.textSecondary }]}>{lead}</Text>
      <ListGroup>
        {messages.map((message, i) => (
          <View
            key={message}
            style={[
              styles.row,
              i < messages.length - 1 && {
                borderBottomColor: theme.border,
                borderBottomWidth: StyleSheet.hairlineWidth,
              },
            ]}
          >
            <Ionicons name="warning-outline" size={20} color={colors.semantic.warning} />
            <Text style={[styles.message, { color: theme.text }]}>{message}</Text>
          </View>
        ))}
      </ListGroup>
      <Button onPress={onFix}>Im Editor beheben</Button>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.small, paddingBottom: spacing.small },
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  side: { flex: 1 },
  close: { alignItems: 'flex-end', justifyContent: 'center', minHeight: 44 },
  closeText: { fontFamily: BODY_FONT, fontSize: 17, color: colors.primary[600] },
  title: { fontFamily: HEADING_FONT_BOLD, fontSize: 17, textAlign: 'center' },
  lead: { fontFamily: BODY_FONT, fontSize: 15 },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.small,
    paddingHorizontal: spacing.small,
    paddingVertical: 12,
  },
  message: { flex: 1, fontFamily: BODY_FONT, fontSize: 16 },
});
