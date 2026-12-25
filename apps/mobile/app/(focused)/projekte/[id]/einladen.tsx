import { inviteToGroupBodySchema } from '@gruenerator/contracts';
import { apiErrorFromResponse, getContractsClient } from '@gruenerator/shared/api';
import { useMutation } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';

import { parseInviteEmails } from '../../../../components/projekte/inviteEmails';
import { SheetHeader } from '../../../../components/projekte/SheetHeader';
import { useDiscardGuard } from '../../../../hooks/useDiscardGuard';
import { useTheme } from '../../../../hooks/useTheme';
import { useNoticeStore } from '../../../../stores/noticeStore';
import { colors, spacing, BODY_FONT } from '../../../../theme';

/** „Per E-Mail einladen“ (nur Admins, der Server prüft es noch einmal). */
export default function ProjektEinladenScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const release = useDiscardGuard(text.trim().length > 0);
  const invite = useMutation({
    mutationFn: async (emails: string[]) => {
      const res = await getContractsClient().groups.invite({
        params: { groupId: id ?? '' },
        body: { emails },
      });
      if (res.status !== 200)
        throw apiErrorFromResponse(res, 'Einladungen konnten nicht versendet werden.');
      return res.body;
    },
  });

  const send = () => {
    const parsed = inviteToGroupBodySchema.safeParse({ emails: parseInviteEmails(text) });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Ungültige E-Mail-Adresse.');
      return;
    }
    invite.mutate(parsed.data.emails, {
      onSuccess: ({ sent, failed }) => {
        const notice = `${sent} Einladung${sent === 1 ? '' : 'en'} versendet.`;
        useNoticeStore
          .getState()
          .show(
            failed.length > 0 ? 'error' : 'success',
            failed.length > 0 ? `${notice} ${failed.length} fehlgeschlagen.` : notice
          );
        release();
        router.back();
      },
      onError: (e) => useNoticeStore.getState().show('error', e.message),
    });
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SheetHeader
        title="Einladen"
        onCancel={() => router.back()}
        actionLabel="Senden"
        actionAccessibilityLabel="Einladungen senden"
        onAction={send}
        canAct={text.trim().length > 0 && !invite.isPending}
        busy={invite.isPending}
      />
      <KeyboardAvoidingView
        behavior="padding"
        style={[styles.flex, { backgroundColor: theme.background }]}
      >
        <View style={styles.form}>
          <TextInput
            value={text}
            onChangeText={(value) => {
              setText(value);
              setError(null);
            }}
            placeholder="name@beispiel.de"
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel="E-Mail-Adressen"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            multiline
            editable={!invite.isPending}
            textAlignVertical="top"
            style={[styles.input, { color: theme.text, backgroundColor: theme.buttonBackground }]}
          />
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.hint, { color: error ? colors.semantic.error : theme.textSecondary }]}
          >
            {error ?? 'Mehrere Adressen mit Komma oder neuer Zeile trennen.'}
          </Text>
        </View>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  form: { flex: 1, padding: spacing.medium, gap: spacing.small },
  input: {
    minHeight: 96,
    fontFamily: BODY_FONT,
    fontSize: 16,
    lineHeight: 22,
    borderRadius: 12,
    padding: 12,
  },
  hint: { fontFamily: BODY_FONT, fontSize: 13 },
});
