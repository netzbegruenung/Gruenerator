import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT, borderRadius, colors, spacing } from '../../theme';
import { BottomSheet } from '../common/BottomSheet';

interface EditMenuProps {
  speechId: string;
  /** Ob der Video-Editor auf diesem Gerät läuft, siehe `isVideoEditorSupported`. */
  editorSupported: boolean;
  /** Wo das Video gerade steht; der Editor beginnt dort. */
  currentTime: () => number;
}

/** „Bearbeiten“: im Video-Editor schneiden oder nur untertiteln, beides in der Web-Ansicht. */
export function EditMenu({ speechId, editorSupported, currentTime }: EditMenuProps) {
  const theme = useTheme();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Beim Öffnen festgehalten: das Video läuft weiter, während das Menü offen ist.
  const [start, setStart] = useState(0);
  const id = encodeURIComponent(speechId);

  // Erst navigieren, wenn das Blatt zu ist: ein Push während das Modal noch
  // ausblendet, geht auf iOS verloren (siehe `BottomSheet.onDismissed`).
  const [pending, setPending] = useState<{ path: string; title: string } | null>(null);
  const openWeb = (path: string, title: string) => {
    setPending({ path, title });
    setOpen(false);
  };
  const navigate = () => {
    if (!pending) return;
    setPending(null);
    router.push({ pathname: '/(fullscreen)/web-viewer', params: pending });
  };
  const ab = Number.isFinite(start) && start >= 1 ? `&ab=${Math.round(start * 10) / 10}` : '';

  return (
    <>
      <Pressable
        onPress={() => {
          setStart(currentTime());
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel="Bearbeiten"
        style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}
      >
        <Ionicons name="create-outline" size={18} color={colors.white} />
        <Text style={styles.triggerText}>Bearbeiten</Text>
      </Pressable>
      <BottomSheet visible={open} onClose={() => setOpen(false)} onDismissed={navigate} padded>
        <View style={styles.options}>
          {editorSupported ? (
            <Option
              icon="film-outline"
              label="Im Editor schneiden"
              color={theme.text}
              onPress={() =>
                openWeb(`/studio/videoeditor?parteitagRede=${id}${ab}`, 'Video-Editor')
              }
            />
          ) : null}
          <Option
            icon="text-outline"
            label="Nur untertiteln"
            color={theme.text}
            onPress={() => openWeb(`/studio/video?parteitagRede=${id}`, 'Untertitel')}
          />
        </View>
      </BottomSheet>
    </>
  );
}

function Option({
  icon,
  label,
  color,
  onPress,
}: {
  icon: 'film-outline' | 'text-outline';
  label: string;
  color: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.option, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={22} color={color} />
      <Text style={[styles.optionText, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxsmall,
    minHeight: 44,
    paddingHorizontal: spacing.medium,
    borderRadius: borderRadius.medium,
    backgroundColor: colors.primary[600],
  },
  triggerText: { fontFamily: BODY_FONT, fontSize: 15, fontWeight: '600', color: colors.white },
  pressed: { opacity: 0.7 },
  options: { paddingVertical: spacing.xsmall },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.small,
    minHeight: 52,
  },
  optionText: { fontFamily: BODY_FONT, fontSize: 16 },
});
