import { MEMORY_TEXT_MAX_CHARS, type MemoryKind } from '@gruenerator/contracts';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';

import { SegmentedControl } from '../../../../components/common/SegmentedControl';
import { useProjectSurface } from '../../../../components/projekte/projectSurface';
import { SheetHeader } from '../../../../components/projekte/SheetHeader';
import { useDiscardGuard } from '../../../../hooks/useDiscardGuard';
import { useProjectMemories } from '../../../../hooks/useProjectMemories';
import { useTheme } from '../../../../hooks/useTheme';
import { useNoticeStore } from '../../../../stores/noticeStore';
import { spacing, BODY_FONT } from '../../../../theme';

const KINDS: Record<MemoryKind, { label: string; hint: string; example: string }> = {
  anweisung: {
    label: 'Anweisung',
    hint: 'Gilt bei jeder Antwort in diesem Projekt.',
    example: 'Zum Beispiel: Immer mit #KVKöln enden.',
  },
  fakt: {
    label: 'Fakt',
    hint: 'Wird genutzt, wenn es zur Frage passt.',
    example: 'Zum Beispiel: Die Kampagne läuft bis Ende März.',
  },
};

/** Etwas ins Projekt-Gedächtnis schreiben; nur die Person selbst sieht es. */
export default function ProjektErinnerungScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const surface = useProjectSurface();
  const { add } = useProjectMemories(id ?? '');
  const [text, setText] = useState('');
  const [kind, setKind] = useState<MemoryKind>('anweisung');
  const release = useDiscardGuard(text.trim().length > 0);

  const save = () =>
    add.mutate(
      { text: text.trim(), kind },
      {
        onSuccess: ({ duplicate }) => {
          if (duplicate)
            useNoticeStore.getState().show('warning', 'Diese Erinnerung gab es schon.');
          release();
          router.back();
        },
        onError: (e) => useNoticeStore.getState().show('error', e.message),
      }
    );

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SheetHeader
        title="Neue Erinnerung"
        onCancel={() => router.back()}
        actionLabel="Speichern"
        actionAccessibilityLabel="Erinnerung speichern"
        onAction={save}
        canAct={text.trim().length > 0 && !add.isPending}
        busy={add.isPending}
      />
      <KeyboardAvoidingView
        behavior="padding"
        style={[styles.flex, { backgroundColor: theme.background }]}
      >
        <View style={styles.form}>
          <SegmentedControl
            options={(Object.keys(KINDS) as MemoryKind[]).map((value) => ({
              value,
              label: KINDS[value].label,
              short: KINDS[value].label,
              disabled: false,
            }))}
            value={kind}
            onChange={(value) => setKind(value as MemoryKind)}
            accessibilityLabel="Art der Erinnerung"
            activeColor={surface.control}
          />
          <Text style={[styles.hint, { color: theme.textSecondary }]}>{KINDS[kind].hint}</Text>
          <TextInput
            value={text}
            onChangeText={setText}
            maxLength={MEMORY_TEXT_MAX_CHARS}
            placeholder={KINDS[kind].example}
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel="Neue Erinnerung für dieses Projekt"
            editable={!add.isPending}
            multiline
            autoFocus
            textAlignVertical="top"
            style={[styles.input, { color: theme.text, backgroundColor: theme.buttonBackground }]}
          />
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
