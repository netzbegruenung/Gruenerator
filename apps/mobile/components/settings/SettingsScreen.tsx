import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { Children, createContext, isValidElement, useContext, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  useColorScheme,
} from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { colors, spacing, BODY_FONT, HEADING_FONT_SEMIBOLD } from '../../theme';
import { CARD_SHADOW } from '../common/CardSection';
import { ContentColumn } from '../common/ContentColumn';
import { useNeutralPageColor } from '../common/NeutralBackdrop';
import { SubpageScreen, UnderHeader } from '../navigation/SubpageScreen';

/**
 * The settings pages, drawn after the „Grünerator App-Einstellungen" design.
 *
 * iOS and Android are two layouts, not one with tweaks: on iOS a section is
 * one white card with hairlines between its rows and the value at the trailing
 * edge (the iOS Settings shape); on Android every row is its own tile, 2 pt
 * apart, the outer corners rounder than the inner ones, with an icon in a mint
 * circle and the value as a second line (Material 3 Expressive). Rows learn
 * where they sit in their section from context, so a page just lists them.
 */
const IOS = Platform.OS === 'ios';

type RowPosition = { first: boolean; last: boolean };
const PositionContext = createContext<RowPosition>({ first: true, last: true });

function usePalette() {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  return {
    theme,
    card: theme.card,
    separator: dark ? colors.grey[700] : 'rgba(60,60,60,0.12)',
    icon: theme.textGreen,
    iconPlate: dark ? colors.secondary[800] : colors.primary[50],
    sectionTitle: IOS ? theme.textSecondary : theme.textGreen,
    destructive: dark ? colors.error[400] : colors.error[700],
  };
}

/**
 * One settings page: the native header (its title on iOS; on Android the page
 * draws the large title itself, under the toolbar's back arrow), the page
 * colour under header and content alike, and a scrolling column of sections.
 */
export function SettingsScreen({ title, children }: { title: string; children: ReactNode }) {
  const pageColor = useNeutralPageColor();
  const { theme } = usePalette();
  return (
    <SubpageScreen title={IOS ? title : ''} pageColor={pageColor}>
      <UnderHeader>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
          <ContentColumn style={IOS ? styles.columnIos : styles.columnAndroid}>
            {IOS ? null : (
              <Text
                style={[styles.largeTitle, { color: theme.text }]}
                accessibilityRole="header"
                maxFontSizeMultiplier={1.6}
              >
                {title}
              </Text>
            )}
            {children}
          </ContentColumn>
        </ScrollView>
      </UnderHeader>
    </SubpageScreen>
  );
}

/** The grey line of prose under a section, or at the top of a page. */
export function SettingsFootnote({ children }: { children: string }) {
  const { theme } = usePalette();
  return <Text style={[styles.footnote, { color: theme.textSecondary }]}>{children}</Text>;
}

/**
 * A titled group of rows with an optional note under it. Without `title` it is
 * a bare group (the Abmelden / Konto löschen pair). `bare` drops the card for
 * content that brings its own surface (the avatar grid, the background tiles).
 */
export function SettingsSection({
  title,
  note,
  bare = false,
  children,
}: {
  title?: string;
  note?: string | null;
  bare?: boolean;
  children: ReactNode;
}) {
  const palette = usePalette();
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={IOS ? styles.sectionIos : styles.sectionAndroid}>
      {title ? (
        <Text
          style={[
            IOS ? styles.sectionTitleIos : styles.sectionTitleAndroid,
            { color: palette.sectionTitle },
          ]}
          accessibilityRole="header"
        >
          {title}
        </Text>
      ) : null}
      {bare ? (
        children
      ) : (
        <View
          style={IOS ? [styles.cardIos, { backgroundColor: palette.card }] : styles.tilesAndroid}
        >
          {rows.map((row, i) => (
            <PositionContext.Provider
              key={row.key ?? i}
              value={{ first: i === 0, last: i === rows.length - 1 }}
            >
              {row}
            </PositionContext.Provider>
          ))}
        </View>
      )}
      {note ? <SettingsFootnote>{note}</SettingsFootnote> : null}
    </View>
  );
}

type RowControl =
  | { kind: 'navigate' }
  | { kind: 'switch'; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }
  | { kind: 'radio'; selected: boolean }
  | { kind: 'external' }
  | { kind: 'none' };

interface SettingsRowProps {
  title: string;
  /** Leading line icon. iOS draws it bare in green, Android in a mint circle. */
  icon?: IoniconsIconName;
  /** Replaces the icon (an avatar). */
  leading?: ReactNode;
  /**
   * The current state. iOS shows it at the trailing edge, Android as the
   * second line — each platform's place for it.
   */
  value?: string | null;
  /** A second line under the title on both platforms (a radio option's hint). */
  subtitle?: string | null;
  /** How many lines the subtitle may take before it is cut off. */
  subtitleLines?: number;
  /** Something small at the trailing edge before the chevron (the avatar thumbnail). */
  trailing?: ReactNode;
  control?: RowControl;
  onPress?: () => void;
  /** A text-only action row: centred-left, green (or red when destructive), no icon. */
  action?: 'default' | 'destructive';
  disabled?: boolean;
}

export function SettingsRow({
  title,
  icon,
  leading,
  value,
  subtitle,
  subtitleLines = 2,
  trailing,
  control = { kind: 'navigate' },
  onPress,
  action,
  disabled,
}: SettingsRowProps) {
  const palette = usePalette();
  const { theme } = palette;
  const { first, last } = useContext(PositionContext);

  // A disabled switch disables its whole row: the row tap toggles too, and a
  // switch is disabled exactly when toggling it is not allowed.
  const rowDisabled = !!disabled || (control.kind === 'switch' && !!control.disabled);
  const press =
    control.kind === 'switch' && !onPress ? () => control.onChange(!control.value) : onPress;
  const androidShape = !IOS && {
    backgroundColor: palette.card,
    boxShadow: CARD_SHADOW,
    borderTopLeftRadius: first ? 16 : 4,
    borderTopRightRadius: first ? 16 : 4,
    borderBottomLeftRadius: last ? 16 : 4,
    borderBottomRightRadius: last ? 16 : 4,
  };

  if (action) {
    return (
      <Pressable
        onPress={press}
        disabled={rowDisabled || !press}
        accessibilityRole="button"
        style={({ pressed }) => [
          IOS ? styles.actionIos : styles.actionAndroid,
          androidShape,
          IOS && !first && { borderTopColor: palette.separator, borderTopWidth: 1 },
          pressed && styles.pressed,
          disabled && styles.disabled,
        ]}
      >
        <Text
          style={[
            styles.actionText,
            { color: action === 'destructive' ? palette.destructive : palette.icon },
          ]}
        >
          {title}
        </Text>
      </Pressable>
    );
  }

  const secondLine = IOS ? subtitle : [subtitle, value].filter(Boolean).join(' · ') || null;
  const lead =
    leading ??
    (icon ? (
      IOS ? (
        <Ionicons name={icon} size={24} color={palette.icon} />
      ) : (
        <View style={[styles.iconPlate, { backgroundColor: palette.iconPlate }]}>
          <Ionicons name={icon} size={22} color={palette.icon} />
        </View>
      )
    ) : null);

  const end = (): ReactNode => {
    switch (control.kind) {
      case 'switch':
        return (
          // Wrapped: as a direct flex child the native switch on iOS 26 is drawn
          // at the top of the row instead of its centre.
          <View>
            <Switch
              value={control.value}
              disabled={control.disabled}
              onValueChange={control.onChange}
              accessibilityLabel={title}
              trackColor={{ true: colors.primary[600], false: colors.grey[300] }}
            />
          </View>
        );
      case 'radio':
        return IOS && control.selected ? (
          <Ionicons name="checkmark" size={22} color={palette.icon} />
        ) : IOS ? (
          <View style={styles.checkSpacer} />
        ) : null;
      case 'external':
        return <Ionicons name="open-outline" size={18} color={theme.textSecondary} />;
      case 'none':
        return null;
      case 'navigate':
        return IOS && press ? (
          <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
        ) : null;
    }
  };

  const radioDot =
    !IOS && control.kind === 'radio' ? (
      <View
        style={[
          styles.radioRing,
          { borderColor: control.selected ? palette.icon : theme.textSecondary },
        ]}
      >
        {control.selected ? (
          <View style={[styles.radioDot, { backgroundColor: palette.icon }]} />
        ) : null}
      </View>
    ) : null;

  const accessibilityState =
    control.kind === 'switch'
      ? { checked: control.value, disabled: rowDisabled }
      : control.kind === 'radio'
        ? { selected: control.selected, disabled: !!disabled }
        : { disabled: !!disabled };

  return (
    <Pressable
      onPress={press}
      disabled={rowDisabled || !press}
      accessibilityRole={
        control.kind === 'switch' ? 'switch' : control.kind === 'radio' ? 'radio' : 'button'
      }
      accessibilityLabel={[title, subtitle, value].filter(Boolean).join(', ')}
      accessibilityState={accessibilityState}
      style={({ pressed }) => [
        IOS ? styles.rowIos : styles.rowAndroid,
        androidShape,
        !IOS && control.kind === 'radio' && styles.rowAndroidRadio,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      {radioDot}
      {lead}
      <View
        style={[
          IOS ? styles.bodyIos : styles.bodyAndroid,
          IOS && subtitle ? styles.bodyIosTall : null,
          IOS && !first && { borderTopColor: palette.separator, borderTopWidth: 1 },
        ]}
      >
        <View style={styles.texts}>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
            {title}
          </Text>
          {secondLine ? (
            <Text
              style={[
                IOS ? styles.subtitleIos : styles.subtitleAndroid,
                { color: theme.textSecondary },
              ]}
              numberOfLines={subtitleLines}
            >
              {secondLine}
            </Text>
          ) : null}
        </View>
        {IOS && value ? (
          <Text style={[styles.valueIos, { color: theme.textSecondary }]} numberOfLines={1}>
            {value}
          </Text>
        ) : null}
        {trailing}
        {end()}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingTop: spacing.small,
    paddingBottom: spacing.xlarge,
  },
  columnIos: { gap: 20 },
  columnAndroid: { gap: 22 },
  largeTitle: {
    fontFamily: HEADING_FONT_SEMIBOLD,
    fontSize: 34,
    lineHeight: 42,
    paddingHorizontal: spacing.xsmall,
  },
  sectionIos: { gap: 7 },
  sectionAndroid: { gap: spacing.xsmall },
  sectionTitleIos: {
    fontFamily: HEADING_FONT_SEMIBOLD,
    fontSize: 16,
    lineHeight: 20,
    paddingHorizontal: 18,
  },
  sectionTitleAndroid: {
    fontFamily: HEADING_FONT_SEMIBOLD,
    fontSize: 15,
    lineHeight: 20,
    paddingHorizontal: spacing.medium,
  },
  footnote: {
    fontFamily: BODY_FONT,
    fontSize: IOS ? 14 : 15,
    lineHeight: IOS ? 18 : 20,
    paddingHorizontal: IOS ? 18 : spacing.medium,
  },
  cardIos: {
    borderRadius: 26,
    borderCurve: 'continuous',
    boxShadow: CARD_SHADOW,
    overflow: 'hidden',
  },
  tilesAndroid: { gap: 2 },
  rowIos: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingLeft: 18,
    paddingRight: spacing.medium,
  },
  rowAndroid: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.medium,
    paddingVertical: 10,
    paddingHorizontal: spacing.medium,
    minHeight: 64,
  },
  rowAndroidRadio: { paddingHorizontal: 20 },
  bodyIos: {
    flex: 1,
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xsmall,
  },
  bodyIosTall: { minHeight: 64, paddingVertical: spacing.xsmall },
  bodyAndroid: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.small,
  },
  texts: { flex: 1, minWidth: 0 },
  title: {
    fontFamily: BODY_FONT,
    fontSize: 17,
    lineHeight: IOS ? 22 : 24,
  },
  subtitleIos: {
    fontFamily: BODY_FONT,
    fontSize: 15,
    lineHeight: 20,
  },
  subtitleAndroid: {
    fontFamily: BODY_FONT,
    fontSize: 14,
    lineHeight: 20,
  },
  valueIos: {
    fontFamily: BODY_FONT,
    fontSize: 17,
    maxWidth: '50%',
  },
  iconPlate: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkSpacer: { width: 22 },
  radioRing: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  actionIos: {
    minHeight: 52,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  actionAndroid: {
    minHeight: 56,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  actionText: {
    fontFamily: BODY_FONT,
    fontSize: 17,
  },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.5 },
});
