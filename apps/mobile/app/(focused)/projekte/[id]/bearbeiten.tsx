import {
  GROUP_COLOR_KEYS,
  GROUP_COLOR_STYLES,
  resolveGroupColor,
  type GroupColor,
} from '@gruenerator/shared/groups';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';

import { ListRow } from '../../../../components/common';
import { ProjectCard } from '../../../../components/projekte/ProjectList';
import { AdvancedSettings } from '../../../../components/projekte/settings/SettingRows';
import { SheetHeader } from '../../../../components/projekte/SheetHeader';
import { GroupAvatar } from '../../../../components/workplace/GroupAvatar';
import { useDiscardGuard } from '../../../../hooks/useDiscardGuard';
import {
  useDeleteGroup,
  useDeleteGroupAvatar,
  useGroupDetails,
  useSetGroupArchived,
  useUpdateGroupInfo,
  useUploadGroupAvatar,
} from '../../../../hooks/useGroups';
import { useTheme } from '../../../../hooks/useTheme';
import { pickImageFromLibrary } from '../../../../services/documentPicker';
import { useNoticeStore } from '../../../../stores/noticeStore';
import { spacing, BODY_FONT } from '../../../../theme';

const NAME_MAX = 100;
const DESCRIPTION_MAX = 500;
/** Der Zähler erscheint erst kurz vor der Grenze. */
const COUNTER_FROM = 450;

/**
 * „Projekt bearbeiten“ als formSheet mit eigener Kopfleiste (nur Admins, der
 * Server prüft es noch einmal): wie das Projekt heißt und aussieht. Das Bild
 * speichert sofort, der Rest mit „Speichern“; bei einem Fehler bleibt der
 * Entwurf stehen. Zugeklappt darunter Archivieren und Löschen. Alles andere
 * steht dort, wo es wirkt: bei Mitgliedern und Rezepten.
 */
export default function ProjektBearbeitenScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const detailsQuery = useGroupDetails(id);
  const group = detailsQuery.data?.group;
  const { mutate, isPending } = useUpdateGroupInfo(id ?? '');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [seeded, setSeeded] = useState(false);
  const [color, setColor] = useState<GroupColor | null>(null);
  const dark = useColorScheme() === 'dark';

  useEffect(() => {
    if (group && !seeded) {
      setName(group.name ?? '');
      setDescription(group.description ?? '');
      setColor(resolveGroupColor(group.color));
      setSeeded(true);
    }
  }, [group, seeded]);

  const unchanged =
    name.trim() === (group?.name ?? '') &&
    description.trim() === (group?.description ?? '') &&
    color === resolveGroupColor(group?.color);
  // Only once the loaded values are seeded; before that nothing was typed.
  const release = useDiscardGuard(seeded && !unchanged);
  const canSave = seeded && name.trim().length > 0 && !unchanged && !isPending && !!id;

  const save = () => {
    if (!canSave) return;
    mutate(
      {
        name: name.trim(),
        description: description.trim(),
        // Das System-Projekt hat keine eigene Farbe.
        ...(!group?.is_system && { color }),
      },
      {
        onSuccess: () => {
          release();
          router.back();
        },
        onError: (error: Error) => useNoticeStore.getState().show('error', error.message),
      }
    );
  };

  const notice = useNoticeStore((s) => s.show);
  const fail = (error: Error) => notice('error', error.message);
  const upload = useUploadGroupAvatar(id ?? '');
  const removeAvatar = useDeleteGroupAvatar(id ?? '');
  const archive = useSetGroupArchived(id ?? '');
  const deleteGroup = useDeleteGroup();
  const imageBusy = upload.isPending || removeAvatar.isPending;

  const changePicture = async () => {
    const picked = await pickImageFromLibrary();
    if (!picked) return;
    const form = new FormData();
    // React Native nimmt statt eines Blobs die Datei-Beschreibung.
    form.append('avatar', {
      uri: picked.uri,
      name: picked.name,
      type: picked.mimeType,
    } as unknown as Blob);
    upload.mutate(form, { onError: fail });
  };

  const toggleArchived = () => {
    const next = !group?.archived_at;
    archive.mutate(next, {
      onSuccess: () =>
        notice('success', next ? 'Projekt archiviert.' : 'Projekt wiederhergestellt.'),
      onError: fail,
    });
  };

  const confirmDelete = () => {
    if (!id) return;
    Alert.alert(
      'Projekt löschen',
      `„${group?.name ?? 'Dieses Projekt'}“ wird für alle Mitglieder in den Papierkorb verschoben und kann 30 Tage lang wiederhergestellt werden.`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Löschen',
          style: 'destructive',
          onPress: () =>
            deleteGroup.mutate(id, {
              onSuccess: () => {
                release();
                router.dismissTo('/projekte');
              },
              onError: fail,
            }),
        },
      ]
    );
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SheetHeader
        title="Projekt bearbeiten"
        onCancel={() => router.back()}
        actionLabel="Speichern"
        onAction={save}
        canAct={canSave}
        busy={isPending}
      />
      <KeyboardAvoidingView
        behavior="padding"
        style={[styles.flex, { backgroundColor: theme.background }]}
      >
        {detailsQuery.isPending ? (
          <View style={styles.center}>
            <ActivityIndicator />
          </View>
        ) : detailsQuery.isError || !group ? (
          <View style={styles.center}>
            <Text style={[styles.headerText, { color: theme.textSecondary }]}>
              Das Projekt konnte nicht geladen werden.
            </Text>
            <Pressable onPress={() => void detailsQuery.refetch()} accessibilityRole="button">
              <Text style={[styles.headerText, styles.save, { color: theme.text }]}>
                Erneut versuchen
              </Text>
            </Pressable>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.form}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
          >
            <View style={styles.image}>
              <GroupAvatar
                groupId={group.id}
                name={group.name}
                avatarUrl={group.avatar_url}
                size={64}
              />
              <Pressable
                onPress={() => void changePicture()}
                disabled={imageBusy}
                accessibilityRole="button"
                style={[styles.imageButton, { backgroundColor: theme.buttonBackground }]}
              >
                {imageBusy ? (
                  <ActivityIndicator />
                ) : (
                  <Text style={[styles.headerText, { color: theme.text }]}>Bild ändern</Text>
                )}
              </Pressable>
              {group.avatar_url && !imageBusy ? (
                <Pressable
                  onPress={() => removeAvatar.mutate(undefined, { onError: fail })}
                  accessibilityRole="button"
                  accessibilityLabel="Bild entfernen"
                  style={styles.imageButton}
                >
                  <Text style={[styles.headerText, { color: theme.textSecondary }]}>Entfernen</Text>
                </Pressable>
              ) : null}
            </View>
            <TextInput
              value={name}
              onChangeText={setName}
              maxLength={NAME_MAX}
              placeholder="Name"
              placeholderTextColor={theme.textSecondary}
              accessibilityLabel="Name"
              editable={!isPending}
              returnKeyType="next"
              style={[styles.name, { color: theme.text, backgroundColor: theme.buttonBackground }]}
            />
            <TextInput
              value={description}
              onChangeText={setDescription}
              maxLength={DESCRIPTION_MAX}
              placeholder="Beschreibung"
              placeholderTextColor={theme.textSecondary}
              accessibilityLabel="Beschreibung"
              editable={!isPending}
              multiline
              textAlignVertical="top"
              style={[
                styles.description,
                { color: theme.text, backgroundColor: theme.buttonBackground },
              ]}
            />
            {description.length >= COUNTER_FROM ? (
              <Text style={[styles.counter, { color: theme.textSecondary }]}>
                {description.length} / {DESCRIPTION_MAX}
              </Text>
            ) : null}
            {group.is_system ? null : (
              <>
                <Text style={[styles.label, { color: theme.textSecondary }]}>Farbe</Text>
                <View accessibilityRole="radiogroup" style={styles.swatches}>
                  {[null, ...GROUP_COLOR_KEYS].map((key) => {
                    const tone = key ? GROUP_COLOR_STYLES[key][dark ? 'dark' : 'light'] : null;
                    const selected = key === color;
                    return (
                      <Pressable
                        key={key ?? 'standard'}
                        onPress={() => setColor(key)}
                        disabled={isPending}
                        accessibilityRole="radio"
                        accessibilityLabel={key ? GROUP_COLOR_STYLES[key].label : 'Standard'}
                        accessibilityState={{ checked: selected, disabled: isPending }}
                        style={[
                          styles.swatch,
                          {
                            backgroundColor: tone?.bg ?? theme.buttonBackground,
                            borderColor: selected ? theme.text : theme.cardBorder,
                            borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
                          },
                        ]}
                      >
                        {selected ? (
                          <Ionicons name="checkmark" size={18} color={tone?.title ?? theme.text} />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
                <AdvancedSettings hint={null}>
                  <ProjectCard>
                    <ListRow
                      dense
                      quiet
                      title={group.archived_at ? 'Projekt wiederherstellen' : 'Projekt archivieren'}
                      value="Archivierte Projekte bleiben lesbar, nehmen aber nichts Neues an."
                      valueLines={2}
                      accessoryType="none"
                      disabled={archive.isPending}
                      onPress={toggleArchived}
                    />
                    <ListRow
                      dense
                      quiet
                      title="Projekt löschen"
                      value="Liegt danach 30 Tage im Papierkorb."
                      destructive
                      accessoryType="none"
                      disabled={deleteGroup.isPending}
                      onPress={confirmDelete}
                      last
                    />
                  </ProjectCard>
                </AdvancedSettings>
              </>
            )}
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.small },
  form: { padding: spacing.medium, paddingBottom: spacing.xxlarge, gap: spacing.small },
  image: { flexDirection: 'row', alignItems: 'center', gap: spacing.small },
  imageButton: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    borderRadius: 22,
    paddingHorizontal: 16,
  },
  headerText: { fontFamily: BODY_FONT, fontSize: 16 },
  save: { fontWeight: '600' },
  name: {
    fontFamily: BODY_FONT,
    fontSize: 16,
    height: 44,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  description: {
    minHeight: 110,
    fontFamily: BODY_FONT,
    fontSize: 16,
    borderRadius: 12,
    padding: 12,
  },
  label: { fontFamily: BODY_FONT, fontSize: 13, marginTop: spacing.small },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.small },
  swatch: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  counter: { fontFamily: BODY_FONT, fontSize: 12, textAlign: 'right' },
});
