import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';

import { BODY_FONT, spacing, typeScale } from '../../theme';
import { COMPOSER_PRESSED } from '../common/ComposerShell';
import { StartComposer } from '../common/StartComposer';

import { projectChatRoute, resetForProjectChat } from './projectChatStart';
import { useProjectSurface } from './projectSurface';

/**
 * Die Eingabe der Projektseite: dieselbe wie auf der Startseite, hier über dem
 * Inhalt. Neben der Modellwahl steht „Teilen". Abschicken führt in den Chat,
 * der im Projekt entsteht. „Teilen" macht ihn für alle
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
  const surface = useProjectSurface();
  const typing = useKeyboardState((s) => s.isVisible);
  const [teamSharedChoice, setTeamShared] = useState(sharedDefault);
  const teamShared = canShare && teamSharedChoice;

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
      <View style={styles.dock} pointerEvents="box-none">
        <StartComposer
          onStart={(start) => {
            resetForProjectChat();
            router.push(projectChatRoute({ ...start, groupId, teamShared }));
          }}
          // Der Server liest für ein Gespräch weder Anweisungen noch Dateien des Projekts.
          offersCall={false}
          surface="floating"
          besideModel={
            <Pressable
              onPress={() => setTeamShared(!teamShared)}
              disabled={!canShare}
              accessibilityRole="switch"
              accessibilityState={{ checked: teamShared, disabled: !canShare }}
              accessibilityLabel="Im Projekt teilen"
              {...(!canShare && { accessibilityHint: 'In diesem Projekt teilen nur Admins.' })}
              style={({ pressed }) => [
                styles.share,
                { borderColor: surface.line },
                teamShared && { backgroundColor: surface.plateStrong, borderColor: 'transparent' },
                pressed && COMPOSER_PRESSED,
              ]}
            >
              {teamShared ? <Ionicons name="checkmark" size={18} color={surface.onPlate} /> : null}
              <Text
                style={[styles.label, { color: teamShared ? surface.onPlate : surface.muted }]}
                numberOfLines={1}
              >
                Teilen
              </Text>
            </Pressable>
          }
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  // Die Maße der Modellwahl daneben (`ModelButton`).
  share: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: spacing.small,
    borderRadius: 22,
    borderWidth: 1,
  },
  label: { fontFamily: BODY_FONT, fontSize: typeScale(16), fontWeight: '700' },
});
