import { formatFileSize } from '@gruenerator/shared/groups';
import { MEETING_CONSENT } from '@gruenerator/shared/utils';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { type PickedRecording } from '../../services/documentPicker';
import { borderRadius, spacing, typography } from '../../theme';
import { BottomSheet } from '../common/BottomSheet';
import { Button } from '../common/Button';

interface UploadSheetProps {
  /** The chosen recording; null = closed. */
  file: PickedRecording | null;
  onSend: (file: PickedRecording) => void;
  onClose: () => void;
}

/** The last step before a recording goes out: without the tick nothing is sent. */
export function UploadSheet({ file, onSend, onClose }: UploadSheetProps) {
  return (
    <BottomSheet visible={file !== null} onClose={onClose} padded>
      {file && <UploadForm file={file} onSend={onSend} onClose={onClose} />}
    </BottomSheet>
  );
}

/** Mounted only while open, so every recording starts without the tick. */
function UploadForm({
  file,
  onSend,
  onClose,
}: Omit<UploadSheetProps, 'file'> & { file: PickedRecording }) {
  const theme = useTheme();
  const [hasConsent, setHasConsent] = useState(false);
  const secondary = [typography.bodySmall, { color: theme.textSecondary }];

  return (
    <View style={styles.root}>
      <Text style={[typography.h3, { color: theme.text }]} accessibilityRole="header">
        Aufnahme hochladen
      </Text>
      <Text style={secondary}>
        Danach bekommst du Zusammenfassung, Beschlüsse und Aufgaben. Lass die App offen, bis alles
        hochgeladen ist.
      </Text>
      <View>
        <Text style={[typography.bodyBold, { color: theme.text }]} numberOfLines={2}>
          {file.name}
        </Text>
        {file.size > 0 && <Text style={secondary}>{formatFileSize(file.size)}</Text>}
      </View>
      <Pressable
        onPress={() => setHasConsent((value) => !value)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: hasConsent }}
        style={[styles.consent, { borderColor: theme.border }]}
      >
        <Ionicons
          name={hasConsent ? 'checkbox' : 'square-outline'}
          size={24}
          color={hasConsent ? theme.textGreen : theme.textSecondary}
        />
        <Text style={[typography.body, styles.consentText, { color: theme.text }]}>
          {MEETING_CONSENT}
        </Text>
      </Pressable>
      <Button onPress={() => onSend(file)} disabled={!hasConsent}>
        Auswerten
      </Button>
      <Button variant="ghost" onPress={onClose}>
        Abbrechen
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.small, paddingTop: spacing.xsmall },
  consent: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.small,
    padding: spacing.small,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: borderRadius.large,
  },
  consentText: { flex: 1 },
});
