import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../../hooks/useTheme';
import { BODY_FONT } from '../../../theme';
import { RowSwitch } from '../../agentura/editor/EditorSubPage';
import { MenuActionSheet } from '../../chat/MenuActionSheet';
import { ListRow } from '../../common';

/**
 * „Erweiterte Einstellungen“ am Ende einer Seite, zugeklappt; nur Admins sehen
 * sie. Was vom Üblichen abweicht, steht auch zugeklappt da (wie im Web).
 */
export function AdvancedSettings({
  active = [],
  hint = 'Gilt für alle im Projekt.',
  children,
}: {
  /** Kurztexte der Einstellungen, die nicht auf dem Standard stehen. */
  active?: readonly string[];
  hint?: string | null;
  children: ReactNode;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.section}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={['Erweiterte Einstellungen', ...active].join(', ')}
        accessibilityState={{ expanded: open }}
        style={styles.header}
      >
        <View style={styles.flex}>
          <Text style={[styles.title, { color: theme.text }]}>Erweiterte Einstellungen</Text>
          {!open && active.length > 0 ? (
            <Text style={[styles.hint, { color: theme.textSecondary }]} numberOfLines={1}>
              {active.join(' · ')}
            </Text>
          ) : null}
        </View>
        <Ionicons
          name={open ? 'chevron-up' : 'chevron-down'}
          size={20}
          color={theme.textSecondary}
        />
      </Pressable>
      {open ? (
        <>
          {hint ? <SettingHint>{hint}</SettingHint> : null}
          {children}
        </>
      ) : null}
    </View>
  );
}

/** Erklärung zu den Einstellungen darunter oder darüber. */
export function SettingHint({ children }: { children: string }) {
  const theme = useTheme();
  return <Text style={[styles.hint, { color: theme.textSecondary }]}>{children}</Text>;
}

/** Schalter; die ganze Zeile schaltet, damit Vorleseprogramme ihn erreichen. */
export function SwitchSetting({
  title,
  hint,
  value,
  onChange,
  disabled,
  last = false,
}: {
  title: string;
  hint: string;
  value: boolean;
  onChange: (next: boolean) => void;
  disabled: boolean;
  last?: boolean;
}) {
  return (
    <ListRow
      dense
      quiet
      title={title}
      value={hint}
      valueLines={3}
      selected={value}
      disabled={disabled}
      onPress={() => onChange(!value)}
      accessory={<RowSwitch value={value} onValueChange={onChange} label={title} />}
      last={last}
    />
  );
}

/** Eine Auswahl: die Zeile zeigt den Stand, Tippen öffnet die Möglichkeiten. */
export function ChoiceSetting<T extends string>({
  title,
  value,
  options,
  onChange,
  disabled,
  last = false,
}: {
  title: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (next: T) => void;
  disabled: boolean;
  last?: boolean;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <ListRow
        dense
        quiet
        title={title}
        value={options.find((o) => o.value === value)?.label ?? null}
        onPress={() => setOpen(true)}
        disabled={disabled}
        last={last}
      />
      <MenuActionSheet
        visible={open}
        theme={theme}
        heading={title}
        actions={options.map((o) => ({
          id: o.value,
          title: o.label,
          state: o.value === value ? ('on' as const) : ('off' as const),
        }))}
        onSelect={(id) => {
          const next = options.find((o) => o.value === id)?.value;
          if (next && next !== value) onChange(next);
        }}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  flex: { flex: 1 },
  title: { fontFamily: BODY_FONT, fontSize: 16 },
  hint: { fontFamily: BODY_FONT, fontSize: 14, lineHeight: 20 },
});
