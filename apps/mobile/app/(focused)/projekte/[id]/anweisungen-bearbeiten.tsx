import { GROUP_INSTRUCTIONS_MAX } from '@gruenerator/contracts';
import { useGroupInstructions, useSetGroupInstructions } from '@gruenerator/shared/groups';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';

import { SheetHeader } from '../../../../components/projekte/SheetHeader';
import { useDiscardGuard } from '../../../../hooks/useDiscardGuard';
import { useTheme } from '../../../../hooks/useTheme';
import { useNoticeStore } from '../../../../stores/noticeStore';
import { spacing, BODY_FONT } from '../../../../theme';

/** Anweisungen anpassen (nur Admins, der Server prüft es noch einmal). Leer heißt: keine. */
export default function ProjektAnweisungenBearbeitenScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const { data: saved, isPending } = useGroupInstructions(id);
  const update = useSetGroupInstructions(id ?? '');
  // null: noch nichts getippt, es gilt der gespeicherte Text.
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? saved ?? '';
  const changed = draft !== null && draft.trim() !== (saved ?? '').trim();
  const release = useDiscardGuard(changed);

  const save = () =>
    update.mutate(text.trim(), {
      onSuccess: () => {
        release();
        router.back();
      },
      onError: (e) => useNoticeStore.getState().show('error', e.message),
    });

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SheetHeader
        title="Anweisungen"
        onCancel={() => router.back()}
        actionLabel="Speichern"
        actionAccessibilityLabel="Anweisungen speichern"
        onAction={save}
        canAct={changed && !update.isPending}
        busy={update.isPending}
      />
      <KeyboardAvoidingView
        behavior="padding"
        style={[styles.flex, { backgroundColor: theme.background }]}
      >
        <View style={styles.form}>
          <TextInput
            value={text}
            onChangeText={setDraft}
            maxLength={GROUP_INSTRUCTIONS_MAX}
            placeholder="Zum Beispiel: Schreibe im Du, in kurzen Sätzen, für Neumitglieder im Ortsverband."
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel="Anweisungen"
            editable={!isPending && !update.isPending}
            multiline
            textAlignVertical="top"
            style={[styles.input, { color: theme.text, backgroundColor: theme.buttonBackground }]}
          />
          <Text style={[styles.hint, { color: theme.textSecondary }]}>
            Gilt für jeden Chat in diesem Projekt.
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
    flex: 1,
    fontFamily: BODY_FONT,
    fontSize: 16,
    lineHeight: 22,
    borderRadius: 12,
    padding: 12,
  },
  hint: { fontFamily: BODY_FONT, fontSize: 13 },
});
