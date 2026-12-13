import { type UnlockOutcome } from '@gruenerator/shared/parteitage';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT, HEADING_FONT_BOLD, borderRadius, colors, spacing } from '../../theme';
import { BottomSheet } from '../common/BottomSheet';

const ERRORS: Record<Exclude<UnlockOutcome, 'ok'>, string> = {
  wrong_password: 'Das Passwort stimmt nicht.',
  rate_limited: 'Zu viele Versuche, bitte versuche es später erneut.',
  error: 'Das Entsperren hat nicht geklappt. Bitte versuche es erneut.',
};

interface UnlockSheetProps {
  visible: boolean;
  title: string;
  busy: boolean;
  onUnlock: (password: string) => Promise<UnlockOutcome>;
  onClose: () => void;
}

export function UnlockSheet({ visible, title, busy, onUnlock, onClose }: UnlockSheetProps) {
  return (
    <BottomSheet visible={visible} onClose={onClose} padded keyboardAvoiding>
      {visible ? (
        <UnlockForm title={title} busy={busy} onUnlock={onUnlock} onClose={onClose} />
      ) : null}
    </BottomSheet>
  );
}

function UnlockForm({ title, busy, onUnlock, onClose }: Omit<UnlockSheetProps, 'visible'>) {
  const theme = useTheme();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const canSubmit = password.length > 0 && !busy;

  const submit = async () => {
    if (!canSubmit) return;
    setError(null);
    const outcome = await onUnlock(password);
    if (outcome !== 'ok') setError(ERRORS[outcome]);
  };

  return (
    <View style={styles.root}>
      <Text style={[styles.heading, { color: theme.text }]} accessibilityRole="header">
        {title}
      </Text>
      <Text style={[styles.body, { color: theme.textSecondary }]}>
        Dieser Parteitag ist passwortgeschützt. Gib das Passwort ein, um die Reden zu sehen.
      </Text>
      <TextInput
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoFocus
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="done"
        onSubmitEditing={() => void submit()}
        placeholder="Passwort"
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel="Passwort"
        style={[
          styles.input,
          {
            color: theme.text,
            backgroundColor: theme.surface,
            borderColor: error ? colors.semantic.error : theme.border,
          },
        ]}
      />
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Pressable onPress={onClose} style={styles.button} accessibilityRole="button">
          <Text style={[styles.buttonText, { color: theme.textSecondary }]}>Abbrechen</Text>
        </Pressable>
        <Pressable
          onPress={() => void submit()}
          disabled={!canSubmit}
          style={[styles.button, styles.primary, !canSubmit && styles.disabled]}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSubmit, busy }}
        >
          <Text style={[styles.buttonText, styles.primaryText]}>Entsperren</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.small, paddingTop: spacing.xsmall, paddingBottom: spacing.small },
  heading: { fontFamily: HEADING_FONT_BOLD, fontSize: 18 },
  body: { fontFamily: BODY_FONT, fontSize: 15, lineHeight: 21 },
  input: {
    fontFamily: BODY_FONT,
    fontSize: 15,
    borderWidth: 1,
    borderRadius: borderRadius.medium,
    paddingHorizontal: spacing.small,
    paddingVertical: spacing.xsmall,
    minHeight: 44,
  },
  error: { fontFamily: BODY_FONT, fontSize: 14, color: colors.semantic.error },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.xsmall },
  button: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.medium,
    borderRadius: borderRadius.medium,
  },
  primary: { backgroundColor: colors.primary[600] },
  disabled: { opacity: 0.4 },
  buttonText: { fontFamily: BODY_FONT, fontSize: 15, fontWeight: '600' },
  primaryText: { color: colors.white },
});
