import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { BODY_FONT, HEADING_FONT_BOLD } from '../../theme';

import { useProjectSurface } from './projectSurface';

const ANDROID = Platform.OS === 'android';

/**
 * Eine Zeile in einer Liste des Projekts. iOS: eine Fläche mit feinen Linien;
 * Android (Material 3 Expressive): einzelne Segmente mit 3 dp Abstand.
 */
export function ProjectListItem({
  index,
  count,
  onPress,
  accessibilityLabel,
  children,
}: {
  index: number;
  count: number;
  onPress: () => void;
  accessibilityLabel: string;
  children: ReactNode;
}) {
  const surface = useProjectSurface();
  const first = index === 0;
  const last = index === count - 1;
  const outer = ANDROID ? 22 : 26;
  const inner = ANDROID ? 6 : 0;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.item,
        {
          backgroundColor: surface.list,
          borderTopLeftRadius: first ? outer : inner,
          borderTopRightRadius: first ? outer : inner,
          borderBottomLeftRadius: last ? outer : inner,
          borderBottomRightRadius: last ? outer : inner,
        },
        ANDROID && !first && styles.gap,
        pressed && styles.pressed,
      ]}
    >
      <View
        style={[
          styles.content,
          !ANDROID &&
            !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: surface.line },
        ]}
      >
        {children}
      </View>
    </Pressable>
  );
}

/** Ein Bereich als Zeile: Symbol, Name, Wert. Alles Weitere steht auf seiner Seite. */
export function ProjectAreaRow({
  icon,
  title,
  value,
  ...item
}: {
  icon: IoniconsIconName;
  title: string;
  value: string | null;
  index: number;
  count: number;
  onPress: () => void;
}) {
  const surface = useProjectSurface();
  return (
    <ProjectListItem {...item} accessibilityLabel={value ? `${title}, ${value}` : title}>
      <View style={styles.area}>
        <View style={ANDROID && [styles.badge, { backgroundColor: surface.plateStrong }]}>
          <Ionicons name={icon} size={22} color={ANDROID ? surface.onPlate : surface.icon} />
        </View>
        <Text style={[styles.areaTitle, { color: surface.text }]} numberOfLines={1}>
          {title}
        </Text>
        {value ? (
          <Text style={[styles.value, { color: surface.muted }]} numberOfLines={1}>
            {value}
          </Text>
        ) : null}
      </View>
    </ProjectListItem>
  );
}

/** Überschrift eines Abschnitts der Übersicht; tippen öffnet ihn ganz. */
export function ProjectSectionTitle({ title, onPress }: { title: string; onPress: () => void }) {
  const surface = useProjectSurface();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title} öffnen`}
      style={styles.section}
    >
      <Text style={[styles.sectionTitle, { color: surface.text }]}>{title}</Text>
      <Ionicons name="chevron-forward" size={20} color={surface.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  item: { paddingHorizontal: 18 },
  gap: { marginTop: 3 },
  pressed: { opacity: 0.7 },
  content: { paddingVertical: 4 },
  area: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: ANDROID ? 52 : 44 },
  badge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -4,
  },
  areaTitle: { flex: 1, fontFamily: BODY_FONT, fontSize: 17 },
  value: { fontFamily: BODY_FONT, fontSize: 16, maxWidth: '45%' },
  section: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 48,
    paddingHorizontal: 20,
  },
  sectionTitle: { fontFamily: HEADING_FONT_BOLD, fontSize: ANDROID ? 18 : 20 },
});
