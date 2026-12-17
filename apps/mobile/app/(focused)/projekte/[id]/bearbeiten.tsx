import { type GroupSharePolicy, type LandesverbandId } from '@gruenerator/contracts';
import {
  landesverbandOptions,
  GROUP_COLOR_KEYS,
  GROUP_COLOR_STYLES,
  resolveGroupColor,
  type GroupColor,
} from '@gruenerator/shared/groups';
import { useAuth } from '@gruenerator/shared/hooks';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';

import { SegmentedControl } from '../../../../components/common/SegmentedControl';
import { canEditCollaboration } from '../../../../components/projekte/settingsRules';
import { SheetHeader } from '../../../../components/projekte/SheetHeader';
import { useDiscardGuard } from '../../../../hooks/useDiscardGuard';
import { useGroupDetails, useUpdateGroupInfo } from '../../../../hooks/useGroups';
import { useTheme } from '../../../../hooks/useTheme';
import { useNoticeStore } from '../../../../stores/noticeStore';
import { spacing, BODY_FONT } from '../../../../theme';

const NAME_MAX = 100;
const DESCRIPTION_MAX = 500;
/** Der Zähler erscheint erst kurz vor der Grenze. */
const COUNTER_FROM = 450;

/**
 * „Name und Beschreibung bearbeiten" als formSheet mit eigener Kopfleiste (`SheetHeader`) (nur Admins, der Server
 * prüft es noch einmal). Wie im Web geht beides über `updateInfo`; bei einem
 * Fehler bleibt der Entwurf stehen, geschlossen wird erst nach Erfolg. Dazu der
 * Abschnitt „Zusammenarbeit“ (Chat-Standard, Teilen und Beiträge, Bearbeiten,
 * Austausch) — nur für Admins, nicht im System-Projekt; gesendet werden nur die
 * geänderten Werte.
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
  const [landesverband, setLandesverband] = useState<LandesverbandId | null>(null);
  const [recipesExclusive, setRecipesExclusive] = useState(false);
  const [chatsSharedDefault, setChatsSharedDefault] = useState(true);
  const [sharePolicy, setSharePolicy] = useState<GroupSharePolicy>('members');
  const [shareWriteDefault, setShareWriteDefault] = useState(true);
  const [austauschEnabled, setAustauschEnabled] = useState(true);
  const [seeded, setSeeded] = useState(false);
  // Stand der Zusammenarbeits-Felder beim Öffnen: verglichen wird damit, nicht mit einem
  // später nachgeladenen `group`, sonst ginge ein veralteter Wert als Änderung raus.
  const [collabBase, setCollabBase] = useState<{
    chatsSharedDefault: boolean;
    sharePolicy: GroupSharePolicy;
    shareWriteDefault: boolean;
    austauschEnabled: boolean;
  } | null>(null);
  const { locale } = useAuth();
  const [color, setColor] = useState<GroupColor | null>(null);
  const dark = useColorScheme() === 'dark';

  useEffect(() => {
    if (group && !seeded) {
      setName(group.name ?? '');
      setDescription(group.description ?? '');
      setLandesverband(group.landesverband ?? null);
      setRecipesExclusive(group.recipes_exclusive === true);
      setColor(resolveGroupColor(group.color));
      const base = {
        chatsSharedDefault: group.chats_shared_default !== false,
        sharePolicy: group.share_policy === 'admins' ? ('admins' as const) : ('members' as const),
        shareWriteDefault: group.share_write_default !== false,
        austauschEnabled: group.austausch_enabled !== false,
      };
      setCollabBase(base);
      setChatsSharedDefault(base.chatsSharedDefault);
      setSharePolicy(base.sharePolicy);
      setShareWriteDefault(base.shareWriteDefault);
      setAustauschEnabled(base.austauschEnabled);
      setSeeded(true);
    }
  }, [group, seeded]);

  const unchanged =
    name.trim() === (group?.name ?? '') &&
    description.trim() === (group?.description ?? '') &&
    landesverband === (group?.landesverband ?? null) &&
    recipesExclusive === (group?.recipes_exclusive === true) &&
    color === resolveGroupColor(group?.color) &&
    chatsSharedDefault === collabBase?.chatsSharedDefault &&
    sharePolicy === collabBase.sharePolicy &&
    shareWriteDefault === collabBase.shareWriteDefault &&
    austauschEnabled === collabBase.austauschEnabled;
  // Only once the loaded values are seeded; before that nothing was typed.
  const release = useDiscardGuard(seeded && !unchanged);
  const showCollaboration =
    !!group && canEditCollaboration(group, detailsQuery.data?.membership.isAdmin === true);
  const canSave = seeded && name.trim().length > 0 && !unchanged && !isPending && !!id;

  const save = () => {
    if (!canSave) return;
    mutate(
      {
        name: name.trim(),
        description: description.trim(),
        landesverband,
        ...(!group?.is_system && { recipesExclusive }),
        color,
        ...(showCollaboration &&
          collabBase && {
            ...(chatsSharedDefault !== collabBase.chatsSharedDefault && { chatsSharedDefault }),
            ...(sharePolicy !== collabBase.sharePolicy && { sharePolicy }),
            ...(shareWriteDefault !== collabBase.shareWriteDefault && { shareWriteDefault }),
            ...(austauschEnabled !== collabBase.austauschEnabled && { austauschEnabled }),
          }),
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
          <View style={styles.form}>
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
            <Text style={[styles.label, { color: theme.textSecondary }]}>Landesverband</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.chipsScroll}
            >
              <View style={styles.chips}>
                {[
                  { id: null, title: 'Keiner' },
                  ...landesverbandOptions(group.audience, locale, landesverband),
                ].map((option) => {
                  const selected = option.id === landesverband;
                  return (
                    <Pressable
                      key={option.id ?? 'none'}
                      onPress={() => setLandesverband(option.id)}
                      disabled={isPending}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      style={[
                        styles.chip,
                        { backgroundColor: selected ? theme.text : theme.buttonBackground },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: selected ? theme.background : theme.text },
                        ]}
                      >
                        {option.title}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
            {!group.is_system && (
              <View style={styles.switchRow}>
                <View style={styles.flex}>
                  <Text style={[styles.switchTitle, { color: theme.text }]}>
                    Nur Projekt-Rezepte verwenden
                  </Text>
                  <Text style={[styles.switchHint, { color: theme.textSecondary }]}>
                    Chats im Projekt schreiben nur mit den Rezepten dieses Projekts.
                  </Text>
                </View>
                <Switch
                  value={recipesExclusive}
                  onValueChange={setRecipesExclusive}
                  disabled={isPending}
                  accessibilityLabel="Nur Projekt-Rezepte verwenden"
                />
              </View>
            )}
            {showCollaboration && (
              <>
                <Text style={[styles.label, { color: theme.textSecondary }]}>Zusammenarbeit</Text>
                <View style={styles.switchRow}>
                  <View style={styles.flex}>
                    <Text style={[styles.switchTitle, { color: theme.text }]}>
                      Chats standardmäßig im Projekt teilen
                    </Text>
                  </View>
                  <Switch
                    value={chatsSharedDefault}
                    onValueChange={setChatsSharedDefault}
                    disabled={isPending}
                    accessibilityLabel="Chats standardmäßig im Projekt teilen"
                  />
                </View>
                <Text style={[styles.switchTitle, { color: theme.text }]}>Teilen und Beiträge</Text>
                <SegmentedControl
                  options={[
                    {
                      value: 'members',
                      label: 'Alle Mitglieder',
                      short: 'Alle Mitglieder',
                      disabled: isPending,
                    },
                    {
                      value: 'admins',
                      label: 'Nur Admins',
                      short: 'Nur Admins',
                      disabled: isPending,
                    },
                  ]}
                  value={sharePolicy}
                  onChange={(value) => setSharePolicy(value === 'admins' ? 'admins' : 'members')}
                  accessibilityLabel="Teilen und Beiträge"
                />
                <View style={styles.switchRow}>
                  <View style={styles.flex}>
                    <Text style={[styles.switchTitle, { color: theme.text }]}>
                      Neue Docs, Tabellen, Präsentationen und Boards sind für alle bearbeitbar
                    </Text>
                  </View>
                  <Switch
                    value={shareWriteDefault}
                    onValueChange={setShareWriteDefault}
                    disabled={isPending}
                    accessibilityLabel="Neue Docs, Tabellen, Präsentationen und Boards sind für alle bearbeitbar"
                  />
                </View>
                <View style={styles.switchRow}>
                  <View style={styles.flex}>
                    <Text style={[styles.switchTitle, { color: theme.text }]}>Austausch</Text>
                    <Text style={[styles.switchHint, { color: theme.textSecondary }]}>
                      Aus: keine neuen Beiträge, vorhandene bleiben lesbar.
                    </Text>
                  </View>
                  <Switch
                    value={austauschEnabled}
                    onValueChange={setAustauschEnabled}
                    disabled={isPending}
                    accessibilityLabel="Austausch"
                  />
                </View>
              </>
            )}
            <Text style={[styles.label, { color: theme.textSecondary }]}>Farbe der Kachel</Text>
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
            {description.length >= COUNTER_FROM ? (
              <Text style={[styles.counter, { color: theme.textSecondary }]}>
                {description.length} / {DESCRIPTION_MAX}
              </Text>
            ) : null}
          </View>
        )}
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.small },
  form: { flex: 1, padding: spacing.medium, gap: spacing.small },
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
    flex: 1,
    fontFamily: BODY_FONT,
    fontSize: 16,
    borderRadius: 12,
    padding: 12,
  },
  label: { fontFamily: BODY_FONT, fontSize: 13, marginTop: spacing.small },
  chipsScroll: { flexGrow: 0 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.small,
    marginTop: spacing.small,
  },
  switchTitle: { fontFamily: BODY_FONT, fontSize: 15 },
  switchHint: { fontFamily: BODY_FONT, fontSize: 13, marginTop: 2 },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
  chipText: { fontFamily: BODY_FONT, fontSize: 14 },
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
