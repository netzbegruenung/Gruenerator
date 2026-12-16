import { useAuthStore } from '@gruenerator/shared/stores';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT } from '../../theme';
import { ProfileAvatar } from '../common/ProfileAvatar';

import { useProjekteTone } from './projekteTone';

interface PostComposerRowProps {
  userName: string | null;
  onPress: () => void;
  /** Im System-Projekt gibt es keine „Gruppe“. */
  placeholder?: string;
}

/** Wie im Web die zugeklappte Zeile über dem Feed: ein Tipp öffnet das Beitragsblatt. */
export function PostComposerRow({
  userName,
  onPress,
  placeholder = 'Schreib etwas an das Projekt …',
}: PostComposerRowProps) {
  const userId = useAuthStore((s) => s.user?.id);
  const theme = useTheme();
  const tone = useProjekteTone();
  return (
    <View style={[styles.card, { backgroundColor: theme.card }]}>
      <ProfileAvatar userId={userId} displayName={userName} size={40} tone={tone} />
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel="Beitrag schreiben"
        style={({ pressed }) => [
          styles.field,
          { backgroundColor: theme.buttonBackground, opacity: pressed ? 0.7 : 1 },
        ]}
      >
        <Text style={[styles.placeholder, { color: theme.textSecondary }]} numberOfLines={1}>
          {placeholder}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 20 },
  field: { flex: 1, height: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: 'center' },
  placeholder: { fontFamily: BODY_FONT, fontSize: 15 },
});
