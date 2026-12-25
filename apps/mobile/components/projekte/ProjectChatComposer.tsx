import {
  animalForModel,
  useAgentStore,
  visibleComposerModels,
  visibleModelAnimals,
} from '@gruenerator/chat';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';

import { useEnabledModelIds } from '../../hooks/useEnabledModelIds';
import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT } from '../../theme';
import { MenuActionSheet } from '../chat/MenuActionSheet';
import { BottomComposerBar } from '../common/BottomComposerBar';

import { projectChatRoute, resetForProjectChat } from './projectChatStart';
import { useProjectSurface } from './projectSurface';

/**
 * Die Eingabe der Projektseite: einzeilig am unteren Rand. Erst beim Tippen
 * kommen „Im Projekt teilen" und die Modellwahl dazu. Abschicken führt in den
 * Chat, der im Projekt entsteht. „Im Projekt teilen" macht ihn für alle
 * Mitglieder les- und schreibbar; es beginnt mit `chats_shared_default` und
 * bleibt aus (gesperrt), wo die Person nicht teilen darf.
 */
export function ProjectChatComposer({
  groupId,
  sharedDefault,
  canShare,
}: {
  groupId: string;
  sharedDefault: boolean;
  canShare: boolean;
}) {
  const router = useRouter();
  const theme = useTheme();
  const surface = useProjectSurface();
  const typing = useKeyboardState((s) => s.isVisible);
  const [teamSharedChoice, setTeamShared] = useState(sharedDefault);
  const teamShared = canShare && teamSharedChoice;
  const [modelsOpen, setModelsOpen] = useState(false);

  const selectedModel = useAgentStore((s) => s.selectedModel);
  const setSelectedModel = useAgentStore((s) => s.setSelectedModel);
  const enabledModelIds = useEnabledModelIds();
  const animals = useMemo(
    () => visibleModelAnimals(new Set(visibleComposerModels(enabledModelIds).map((m) => m.id))),
    [enabledModelIds]
  );
  const model = animalForModel(animals, selectedModel);

  const start = (text: string) => {
    resetForProjectChat();
    router.push(projectChatRoute({ groupId, text, teamShared }));
  };

  const android = Platform.OS === 'android';
  const options = typing ? (
    <View style={[styles.options, android && styles.optionsAndroid]}>
      {android ? (
        <Pressable
          onPress={() => setTeamShared(!teamShared)}
          disabled={!canShare}
          accessibilityRole="switch"
          accessibilityState={{ checked: teamShared, disabled: !canShare }}
          accessibilityLabel="Im Projekt teilen"
          style={[
            styles.chip,
            { borderColor: surface.line },
            teamShared && { backgroundColor: surface.plateStrong, borderColor: 'transparent' },
          ]}
        >
          {teamShared ? <Ionicons name="checkmark" size={18} color={surface.onPlate} /> : null}
          <Text style={[styles.label, styles.bold, { color: surface.onPlate }]}>
            Im Projekt teilen
          </Text>
        </Pressable>
      ) : (
        <View style={styles.share}>
          <Text style={[styles.label, { color: surface.text }]}>Im Projekt teilen</Text>
          <Switch
            value={teamShared}
            onValueChange={setTeamShared}
            disabled={!canShare}
            accessibilityLabel="Im Projekt teilen"
            {...(!canShare && { accessibilityHint: 'In diesem Projekt teilen nur Admins.' })}
            trackColor={{ true: surface.control }}
            style={styles.switch}
          />
        </View>
      )}
      <Pressable
        onPress={() => setModelsOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Modell: ${model.name}`}
        style={[android ? styles.chip : styles.model, { borderColor: surface.line }]}
      >
        <Text style={[styles.label, android && styles.bold, { color: surface.text }]}>
          {model.name}
        </Text>
        <Ionicons name="chevron-down" size={16} color={surface.text} />
      </Pressable>
    </View>
  ) : null;

  return (
    <>
      {typing ? (
        <Pressable
          onPress={() => Keyboard.dismiss()}
          accessibilityRole="button"
          accessibilityLabel="Eingabe schließen"
          style={[StyleSheet.absoluteFill, { backgroundColor: surface.veil }]}
        />
      ) : null}
      <View
        // Beim Tippen deckend: sonst scheint die Übersicht durch die Einstellungen.
        style={[styles.dock, typing && { backgroundColor: surface.page }]}
        pointerEvents="box-none"
      >
        <BottomComposerBar
          placeholder="Grünerator schreiben …"
          onSend={start}
          showActionSheet
          surface="floating"
          accentColor={surface.control}
          {...(android ? { header: options } : { footer: options })}
        />
      </View>
      <MenuActionSheet
        visible={modelsOpen}
        theme={theme}
        heading="Modell"
        actions={animals.map((animal) => ({
          id: animal.modelId,
          title: animal.name,
          state: animal.id === model.id ? ('on' as const) : ('off' as const),
        }))}
        onSelect={(id) => {
          const picked = animals.find((animal) => animal.modelId === id);
          if (picked) setSelectedModel(picked.modelId);
        }}
        onClose={() => setModelsOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  options: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    minHeight: 48,
  },
  optionsAndroid: { justifyContent: 'flex-start', gap: 8, paddingBottom: 10 },
  share: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  // React Native setzt Schalter sonst an den oberen Rand der Zeile.
  switch: { alignSelf: 'center' },
  model: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 48,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  label: { fontFamily: BODY_FONT, fontSize: 15 },
  bold: { fontWeight: '700' },
});
