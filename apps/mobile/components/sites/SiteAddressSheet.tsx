import { checkSiteHandle, type CheckSubdomainResponse } from '@gruenerator/contracts';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { checkAddress, useChangeAddress } from '../../hooks/useSites';
import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT, HEADING_FONT_BOLD, borderRadius, colors, spacing } from '../../theme';
import { BottomSheet } from '../common/BottomSheet';

import { addressProblem } from './siteDetail';
import { confirmDone } from './siteFeedback';

const MAX_LENGTH = 30;
const CHECK_DELAY_MS = 400;

/** Same rule as the web field: lowercase letters, digits and single hyphens. */
function normalize(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .replace(/--+/g, '-')
    .slice(0, MAX_LENGTH);
}

/**
 * Changing the address of a never-published site. Sends only `subdomain`: every other field of
 * `PUT /api/sites/:id` is content and belongs to the editor's draft.
 */
export function SiteAddressSheet({
  siteId,
  current,
  host,
  onClose,
}: {
  siteId: string;
  /** The saved address; null = closed. */
  current: string | null;
  /** `grsites.de/` before the field. */
  host: string;
  onClose: () => void;
}) {
  return (
    <BottomSheet visible={current !== null} onClose={onClose} padded keyboardAvoiding>
      {current !== null ? (
        <AddressForm siteId={siteId} current={current} host={host} onClose={onClose} />
      ) : null}
    </BottomSheet>
  );
}

function AddressForm({
  siteId,
  current,
  host,
  onClose,
}: {
  siteId: string;
  current: string;
  host: string;
  onClose: () => void;
}) {
  const theme = useTheme();
  const change = useChangeAddress(siteId);
  const [draft, setDraft] = useState(current);
  const [check, setCheck] = useState<{ handle: string; result: CheckSubdomainResponse } | null>(
    null
  );

  // Ask the server only for a well-formed, changed address, and only once typing pauses.
  useEffect(() => {
    if (draft === current || !checkSiteHandle(draft).ok) return;
    let alive = true;
    const timer = setTimeout(() => {
      checkAddress(draft)
        .then((result) => alive && setCheck({ handle: draft, result }))
        .catch(() => {});
    }, CHECK_DELAY_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [draft, current]);

  const result = check?.handle === draft ? check.result : null;
  const problem = addressProblem(draft, current, result);
  const canSave = draft !== current && problem === null && result?.available === true;

  const save = () => {
    if (!canSave) return;
    change.mutate(draft, {
      onSuccess: () => {
        confirmDone('Adresse gespeichert', `${host}${draft}`);
        onClose();
      },
    });
  };

  let status: { text: string; tone: 'error' | 'ok' | 'busy' } | null = null;
  if (problem) status = { text: problem, tone: 'error' };
  else if (draft !== current && !result) status = { text: 'Wird geprüft …', tone: 'busy' };
  else if (canSave) status = { text: 'Frei', tone: 'ok' };
  const statusColour =
    status?.tone === 'error'
      ? colors.semantic.error
      : status?.tone === 'ok'
        ? colors.primary[600]
        : theme.textSecondary;

  return (
    <View style={styles.root}>
      {/* Cancel left, save right, both above the keyboard: the iOS edit-sheet pattern. */}
      <View style={styles.bar}>
        <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" style={styles.side}>
          <Text style={styles.barButton}>Abbrechen</Text>
        </Pressable>
        <Text style={[styles.heading, { color: theme.text }]} accessibilityRole="header">
          Adresse
        </Text>
        <Pressable
          onPress={save}
          disabled={!canSave || change.isPending}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSave || change.isPending }}
          style={[styles.side, styles.sideEnd]}
        >
          {change.isPending ? (
            <ActivityIndicator size="small" color={colors.primary[600]} />
          ) : (
            <Text style={[styles.barButton, styles.barSave, !canSave && styles.barDisabled]}>
              Sichern
            </Text>
          )}
        </Pressable>
      </View>
      <View style={[styles.field, { borderColor: problem ? colors.semantic.error : theme.border }]}>
        <Text style={[styles.prefix, { color: theme.textSecondary }]}>{host}</Text>
        <TextInput
          value={draft}
          onChangeText={(text) => setDraft(normalize(text))}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          keyboardType="url"
          maxLength={MAX_LENGTH}
          returnKeyType="done"
          onSubmitEditing={save}
          placeholder="dein-name"
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel="Adresse"
          accessibilityHint={status?.text}
          style={[styles.input, { color: theme.text }]}
        />
      </View>
      <View style={styles.statusLine} accessibilityLiveRegion="polite">
        {status?.tone === 'busy' ? (
          <ActivityIndicator size="small" color={theme.textSecondary} />
        ) : status ? (
          <Ionicons
            name={status.tone === 'ok' ? 'checkmark-circle' : 'close-circle'}
            size={16}
            color={statusColour}
          />
        ) : null}
        <Text style={[styles.status, { color: statusColour }]}>{status?.text ?? ' '}</Text>
      </View>
      {change.isError ? (
        <Text style={[styles.status, { color: colors.semantic.error }]}>
          {change.error.message}
        </Text>
      ) : null}
      <Text style={[styles.rules, { color: theme.textSecondary }]}>
        Nur Kleinbuchstaben, Ziffern und Bindestriche. Nach dem ersten Veröffentlichen nicht mehr
        änderbar.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.small, paddingTop: spacing.xsmall, paddingBottom: spacing.small },
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  side: { flex: 1, minHeight: 44, justifyContent: 'center' },
  sideEnd: { alignItems: 'flex-end' },
  barButton: { fontFamily: BODY_FONT, fontSize: 17, color: colors.primary[600] },
  barSave: { fontWeight: '700' },
  barDisabled: { opacity: 0.4 },
  heading: { fontFamily: HEADING_FONT_BOLD, fontSize: 17, textAlign: 'center' },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 20 },
  rules: { fontFamily: BODY_FONT, fontSize: 13 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: borderRadius.medium,
    paddingHorizontal: spacing.small,
    minHeight: 48,
  },
  prefix: { fontFamily: BODY_FONT, fontSize: 16 },
  // 16 px and up: smaller text makes iOS zoom into a focused field.
  input: { flex: 1, minWidth: 0, fontFamily: BODY_FONT, fontSize: 16, paddingVertical: 10 },
  status: { fontFamily: BODY_FONT, fontSize: 14 },
});
