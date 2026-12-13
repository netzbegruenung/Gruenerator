import { checkSiteHandle, type CheckSubdomainResponse } from '@gruenerator/contracts';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { checkAddress, useChangeAddress } from '../../hooks/useSites';
import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT, HEADING_FONT_BOLD, borderRadius, colors, spacing } from '../../theme';
import { BottomSheet } from '../common/BottomSheet';
import { Button } from '../common/Button';

import { addressProblem } from './siteDetail';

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
    change.mutate(draft, { onSuccess: onClose });
  };

  let status: string | null = null;
  if (problem) status = problem;
  else if (draft !== current && !result) status = 'Adresse wird geprüft …';
  else if (canSave) status = 'Diese Adresse ist frei';

  return (
    <View style={styles.root}>
      <Text style={[styles.heading, { color: theme.text }]} accessibilityRole="header">
        Adresse ändern
      </Text>
      <View style={[styles.field, { borderColor: problem ? colors.semantic.error : theme.border }]}>
        <Text style={[styles.prefix, { color: theme.textSecondary }]}>{host}</Text>
        <TextInput
          value={draft}
          onChangeText={(text) => setDraft(normalize(text))}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          maxLength={MAX_LENGTH}
          returnKeyType="done"
          onSubmitEditing={save}
          placeholder="dein-name"
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel="Adresse"
          accessibilityHint={status ?? undefined}
          style={[styles.input, { color: theme.text }]}
        />
      </View>
      <Text
        style={[styles.status, { color: problem ? colors.semantic.error : theme.textSecondary }]}
        accessibilityLiveRegion="polite"
      >
        {status ?? ' '}
      </Text>
      {change.isError ? (
        <Text style={[styles.status, { color: colors.semantic.error }]}>
          {change.error.message}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button variant="ghost" onPress={onClose}>
          Abbrechen
        </Button>
        <Button onPress={save} disabled={!canSave} loading={change.isPending}>
          Speichern
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.small, paddingTop: spacing.xsmall, paddingBottom: spacing.small },
  heading: { fontFamily: HEADING_FONT_BOLD, fontSize: 18 },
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
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.xsmall },
});
